import { formatCaptureError } from '@/lib/background-tabs';
import {
  cloneBatchState,
  createEmptyBatchState,
  recoverInterruptedBatchState,
  resolveBatchControllerDeps,
  withTimeout,
  type BatchCaptureController,
  type BatchCaptureControllerDeps,
} from '@/lib/batch-state-utils';
import { assertCapturableUrl } from '@/lib/html-capture-utils';
import type { BatchCaptureItem, BatchCaptureState, CaptureRecord } from '@/lib/types';

export {
  BATCH_CAPTURE_CONCURRENCY,
  BATCH_ITEM_TIMEOUT_MS,
  BATCH_STATE_STORAGE_KEY,
  createEmptyBatchState,
  sanitizeBatchState,
  type BatchCaptureController,
  type BatchCaptureControllerDeps,
} from '@/lib/batch-state-utils';

function isItemDone(item: BatchCaptureItem): boolean {
  return item.status === 'done';
}

export function createBatchCaptureController(
  rawDeps: BatchCaptureControllerDeps,
): BatchCaptureController {
  const deps = resolveBatchControllerDeps(rawDeps);

  let state: BatchCaptureState = createEmptyBatchState();
  let hydratePromise: Promise<void> | null = null;
  let runningWorkers = 0;
  let finalizing = false;
  let openWorkbenchOnFinish = false;
  let resetPinnedOnQualify = false;
  let idleWaiters: Array<() => void> = [];

  const activeBatchTabMap = new Map<
    number,
    { batchId: string; batchIndex: number; batchCreatedAt: number }
  >();

  function resolveIdleWaiters(): void {
    if (runningWorkers > 0 || finalizing) return;
    const waiters = idleWaiters;
    idleWaiters = [];
    for (const resolve of waiters) resolve();
  }

  function updateBadge(): void {
    if (state.status !== 'running' || state.items.length === 0) {
      void deps.setBadgeText('');
      return;
    }
    const completed = state.items.filter(
      (item) => item.status === 'done' || item.status === 'error',
    ).length;
    void deps.setBadgeText(`${completed}/${state.items.length}`);
  }

  function emitState(persist = true): void {
    const snapshot = cloneBatchState(state);
    updateBadge();
    deps.broadcast({ type: 'BATCH_STATE_UPDATED', state: snapshot });
    if (persist) {
      void deps.savePersistedState(snapshot);
    }
  }

  async function ensureHydrated(): Promise<void> {
    if (!hydratePromise) {
      hydratePromise = (async () => {
        const persisted = await deps.loadPersistedState();
        if (state.status !== 'idle') return;
        const { state: next, recovered } = recoverInterruptedBatchState(persisted);
        state = next;
        if (recovered) emitState(true);
      })();
    }
    await hydratePromise;
  }

  function findItemByTabId(tabId: number): BatchCaptureItem | undefined {
    const binding = activeBatchTabMap.get(tabId);
    if (!binding || binding.batchId !== state.batchId) return undefined;
    return state.items.find((item) => item.batchIndex === binding.batchIndex);
  }

  async function runSingleBatchItem(
    batchId: string,
    batchCreatedAt: number,
    item: BatchCaptureItem,
  ): Promise<void> {
    if (deps.activeCaptureTabIds.has(item.tabId)) {
      item.status = 'error';
      item.error = '该标签页正在生成长图，请稍候…';
      delete item.progressMessage;
      emitState(true);
      return;
    }

    deps.activeCaptureTabIds.add(item.tabId);
    activeBatchTabMap.set(item.tabId, {
      batchId,
      batchIndex: item.batchIndex,
      batchCreatedAt,
    });

    item.status = 'capturing';
    item.progressMessage = '正在准备生成长图…';
    delete item.error;
    emitState(true);

    try {
      const tab = await deps.getTab(item.tabId);
      if (!tab) throw new Error('标签页已关闭，无法截取。');
      if (tab.title?.trim()) item.title = tab.title.trim();
      if (tab.url) item.url = tab.url;
      if (tab.discarded) {
        throw new Error('标签页处于休眠状态，请先切到该页激活后再试。');
      }
      assertCapturableUrl(tab.url);

      await deps.executeCaptureScript(item.tabId);
      const result = await withTimeout(
        deps.sendRunCapture(item.tabId),
        deps.itemTimeoutMs,
        '该标签页截取超时，已跳过，可稍后重试。',
      );
      if (!result?.ok) {
        throw new Error(result?.error ?? '生成长图失败，请刷新页面后重试。');
      }

      if (!isItemDone(item)) {
        item.status = 'done';
        item.captureId = result.captureId;
        item.progressMessage = '已生成';
        delete item.error;
        emitState(true);
      }
    } catch (error) {
      if (!isItemDone(item)) {
        item.status = 'error';
        item.error = formatCaptureError(error);
        delete item.progressMessage;
        emitState(true);
      }
    } finally {
      activeBatchTabMap.delete(item.tabId);
      deps.activeCaptureTabIds.delete(item.tabId);
    }
  }

  function finishDrainIfComplete(): void {
    if (runningWorkers > 0) return;
    const hasPending = state.items.some(
      (item) => item.status === 'queued' || item.status === 'capturing' || item.status === 'saving',
    );
    if (hasPending) return;

    const shouldOpenWorkbench = openWorkbenchOnFinish;
    openWorkbenchOnFinish = false;

    if (state.status === 'running') {
      state.status = state.items.length > 0 ? 'done' : 'idle';
      emitState(true);
    }

    const succeededCount = state.items.filter(
      (item) => item.status === 'done' && item.captureId,
    ).length;
    const shouldResetPinned = resetPinnedOnQualify && succeededCount >= 2;
    if (shouldResetPinned) resetPinnedOnQualify = false;

    if (shouldOpenWorkbench) {
      const firstSuccess = state.items.find((item) => item.status === 'done' && item.captureId);
      if (firstSuccess?.captureId) {
        void deps
          .openWorkbench(firstSuccess.captureId, { reason: 'batch-complete' })
          .catch(() => undefined);
      }
    }

    finalizing = true;
    void (async () => {
      if (shouldResetPinned) {
        await deps.clearPinnedMergedBatch().catch(() => undefined);
      }
      await deps.refreshContextMenus().catch(() => undefined);
    })().finally(() => {
      finalizing = false;
      resolveIdleWaiters();
    });
  }

  function scheduleDrain(): void {
    const { batchId, createdAt } = state;
    if (!batchId || createdAt === null) return;

    while (runningWorkers < deps.concurrency) {
      const nextItem = state.items.find((item) => item.status === 'queued');
      if (!nextItem) break;

      nextItem.status = 'capturing';
      runningWorkers += 1;

      void runSingleBatchItem(batchId, createdAt, nextItem).finally(() => {
        runningWorkers -= 1;
        if (state.items.some((item) => item.status === 'queued')) {
          scheduleDrain();
        } else {
          finishDrainIfComplete();
        }
      });
    }
  }

  return {
    async getState(): Promise<BatchCaptureState> {
      await ensureHydrated();
      return cloneBatchState(state);
    },

    async startBatch(rawTabIds: readonly number[]): Promise<BatchCaptureState> {
      await ensureHydrated();
      if (state.status === 'running' || runningWorkers > 0) {
        throw new Error('当前已有批量生成任务正在进行，请等待完成。');
      }

      const uniqueTabIds = [...new Set(rawTabIds.filter((id) => Number.isInteger(id)))];
      if (uniqueTabIds.length === 0) {
        throw new Error('请至少选择一个可生成的网页标签。');
      }

      const snapshots = await Promise.all(uniqueTabIds.map((tabId) => deps.getTab(tabId)));
      const batchId = deps.createBatchId();
      const createdAt = deps.now();

      const items: BatchCaptureItem[] = uniqueTabIds.map((tabId, batchIndex) => {
        const snap = snapshots[batchIndex];
        return {
          tabId,
          batchIndex,
          title: snap?.title?.trim() || snap?.url || '未命名网页',
          url: snap?.url || '',
          status: 'queued',
          progressMessage: '等待生成…',
        };
      });

      state = { batchId, createdAt, status: 'running', items };
      openWorkbenchOnFinish = true;
      resetPinnedOnQualify = true;
      emitState(true);
      scheduleDrain();

      return cloneBatchState(state);
    },

    async retryItem(batchIndex: number): Promise<BatchCaptureState> {
      await ensureHydrated();
      if (!state.batchId || state.createdAt === null) {
        throw new Error('当前没有可重试的批量任务。');
      }
      const item = state.items.find((entry) => entry.batchIndex === batchIndex);
      if (!item) throw new Error('未找到对应的失败条目。');
      if (item.status !== 'error') throw new Error('仅支持重试失败的页面条目。');

      item.status = 'queued';
      item.progressMessage = '等待重试…';
      delete item.error;
      state.status = 'running';
      emitState(true);
      scheduleDrain();

      return cloneBatchState(state);
    },

    async dismissItem(batchIndex: number): Promise<BatchCaptureState> {
      await ensureHydrated();
      const index = state.items.findIndex((entry) => entry.batchIndex === batchIndex);
      if (index === -1) return cloneBatchState(state);

      const target = state.items[index]!;
      if (target.status === 'capturing' || target.status === 'saving') {
        throw new Error('该条目正在生成中，暂时无法移除。');
      }

      state.items.splice(index, 1);
      if (state.items.length === 0 && runningWorkers === 0) {
        state = createEmptyBatchState();
      }
      emitState(true);
      return cloneBatchState(state);
    },

    handleTabProgress(tabId: number | undefined, message: string): boolean {
      if (typeof tabId !== 'number') return false;
      const item = findItemByTabId(tabId);
      if (!item) return false;
      item.progressMessage = message;
      emitState(false);
      return true;
    },

    handleTabUploadSaving(tabId: number | undefined): boolean {
      if (typeof tabId !== 'number') return false;
      const item = findItemByTabId(tabId);
      if (!item) return false;
      item.status = 'saving';
      item.progressMessage = '正在保存到本地工作台…';
      emitState(true);
      return true;
    },

    async handleTabUploadSaveCapture(
      tabId: number | undefined,
      record: CaptureRecord,
    ): Promise<{ handled: boolean; record?: CaptureRecord }> {
      if (typeof tabId !== 'number') return { handled: false };
      const binding = activeBatchTabMap.get(tabId);
      if (!binding || binding.batchId !== state.batchId) {
        return { handled: false };
      }

      const item = state.items.find((entry) => entry.batchIndex === binding.batchIndex);
      const enriched: CaptureRecord = {
        ...record,
        batchId: binding.batchId,
        batchIndex: binding.batchIndex,
        batchCreatedAt: binding.batchCreatedAt,
      };

      await deps.saveCapture(enriched);

      if (item) {
        item.status = 'done';
        item.captureId = enriched.id;
        item.title = enriched.title || item.title;
        item.url = enriched.url || item.url;
        item.progressMessage = '已生成';
        delete item.error;
        emitState(true);
      }

      deps.broadcast({
        type: 'CAPTURES_CHANGED',
        reason: 'saved',
        captureId: enriched.id,
        batchId: binding.batchId,
      });
      void deps.refreshContextMenus().catch(() => undefined);

      return { handled: true, record: enriched };
    },

    async handleCaptureDeleted(captureId: string): Promise<void> {
      await ensureHydrated();
      const index = state.items.findIndex((item) => item.captureId === captureId);
      if (index === -1) return;
      state.items.splice(index, 1);
      if (state.items.length === 0 && runningWorkers === 0) state = createEmptyBatchState();
      emitState(true);
    },

    async handleAllCapturesCleared(): Promise<void> {
      await ensureHydrated();
      if (state.status === 'idle' && state.items.length === 0) return;
      if (state.status !== 'running' && runningWorkers === 0) {
        state = createEmptyBatchState();
        emitState(true);
        return;
      }
      state.items = state.items.filter((item) => item.status !== 'done');
      if (state.items.length === 0 && runningWorkers === 0) state = createEmptyBatchState();
      emitState(true);
    },

    waitForIdle(): Promise<void> {
      if (
        runningWorkers === 0 &&
        !finalizing &&
        !state.items.some((item) => item.status === 'queued')
      ) {
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        idleWaiters.push(resolve);
      });
    },
  };
}
