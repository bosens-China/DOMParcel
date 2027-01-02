import { afterEach, describe, expect, it, vi } from 'vitest';
import { listCapturableTabsInCurrentWindow, openOrFocusWorkbench } from './background-tabs';
import { createBatchCaptureController, createEmptyBatchState } from './batch-capture';
import {
  getResolvedPinnedMergedBatchId,
  recoverInterruptedBatchState,
  setValidatedPinnedMergedBatch,
} from './batch-state-utils';
import { PINNED_MERGED_BATCH_STORAGE_KEY } from './storage';
import type { BackgroundBroadcastMessage, BatchCaptureState, CaptureRecord } from './types';

function makeRecord(id: string, title: string): CaptureRecord {
  return {
    id,
    url: `https://example.com/${id}`,
    title,
    capturedAt: Date.now(),
    cssWidth: 1200,
    cssHeight: 2400,
    scale: 1,
    pixelWidth: 1200,
    pixelHeight: 2400,
    tiles: [
      {
        index: 0,
        yOffset: 0,
        width: 1200,
        height: 2400,
        blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' }),
      },
    ],
    totalBytes: 3,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('createBatchCaptureController', () => {
  it('runs with controlled concurrency=2, attaches batch metadata by tabId, updates badge, and opens Workbench once with first success', async () => {
    const activeCaptureTabIds = new Set<number>();
    const savedRecords: CaptureRecord[] = [];
    const badges: string[] = [];
    const broadcasts: BackgroundBroadcastMessage[] = [];
    const openedWorkbench: Array<{ captureId?: string; reason?: string }> = [];
    const events: string[] = [];
    let persisted: BatchCaptureState = createEmptyBatchState();

    let currentActive = 0;
    let peakActive = 0;

    const tabs = new Map<number, { id: number; title: string; url: string; discarded: boolean }>([
      [10, { id: 10, title: '页面 0', url: 'https://a.test/0', discarded: false }],
      [11, { id: 11, title: '页面 1', url: 'https://a.test/1', discarded: false }],
      [12, { id: 12, title: '页面 2', url: 'https://a.test/2', discarded: false }],
      [13, { id: 13, title: '页面 3', url: 'https://a.test/3', discarded: false }],
    ]);

    const controller = createBatchCaptureController({
      activeCaptureTabIds,
      concurrency: 2,
      createBatchId: () => 'batch-1',
      now: () => 1_700_000_000_000,
      getTab: async (tabId) => tabs.get(tabId),
      executeCaptureScript: async () => undefined,
      sendRunCapture: async (tabId) => {
        currentActive += 1;
        peakActive = Math.max(peakActive, currentActive);
        // 故意让 tab 11 比 tab 10 更早完成，验证并发乱序下仍按 batchIndex 归属
        await new Promise((r) => setTimeout(r, tabId === 10 ? 30 : 10));
        controller.handleTabUploadSaving(tabId);
        const capId = `cap-${tabId}`;
        await controller.handleTabUploadSaveCapture(tabId, makeRecord(capId, `页面 ${tabId}`));
        currentActive -= 1;
        return { ok: true, captureId: capId };
      },
      saveCapture: async (record) => {
        savedRecords.push(record);
      },
      clearPinnedMergedBatch: async () => {
        events.push('clearPinned');
      },
      refreshContextMenus: async () => {
        events.push('refreshMenus');
      },
      openWorkbench: async (captureId, options) => {
        openedWorkbench.push({ captureId, reason: options?.reason });
      },
      setBadgeText: async (text) => {
        badges.push(text);
      },
      broadcast: (msg) => broadcasts.push(msg),
      loadPersistedState: async () => persisted,
      savePersistedState: async (next) => {
        persisted = next;
      },
    });

    const initial = await controller.startBatch([10, 11, 12, 13]);
    expect(initial.status).toBe('running');
    expect(initial.items).toHaveLength(4);

    await controller.waitForIdle();

    expect(peakActive).toBe(2);
    expect(activeCaptureTabIds.size).toBe(0);
    expect(savedRecords).toHaveLength(4);
    expect(
      savedRecords.map((r) => ({ id: r.id, batchId: r.batchId, batchIndex: r.batchIndex })),
    ).toEqual(
      expect.arrayContaining([
        { id: 'cap-10', batchId: 'batch-1', batchIndex: 0 },
        { id: 'cap-11', batchId: 'batch-1', batchIndex: 1 },
        { id: 'cap-12', batchId: 'batch-1', batchIndex: 2 },
        { id: 'cap-13', batchId: 'batch-1', batchIndex: 3 },
      ]),
    );
    // 全部结束后仅打开一次工作台，且定位到按 batchIndex 排最前的成功项 cap-10
    expect(openedWorkbench).toEqual([{ captureId: 'cap-10', reason: 'batch-complete' }]);
    expect(badges).toContain('0/4');
    expect(badges.at(-1)).toBe('');
    expect(broadcasts.some((m) => m.type === 'BATCH_STATE_UPDATED')).toBe(true);
    expect(persisted.status).toBe('done');
    // 新批次 >=2 条成功完成时自动清掉旧的固定批次，并在刷新右键菜单前完成
    const clearIndex = events.indexOf('clearPinned');
    expect(clearIndex).toBeGreaterThanOrEqual(0);
    expect(events.lastIndexOf('refreshMenus')).toBeGreaterThan(clearIndex);
  });

  it('skips discarded tabs without executing scripts, does not open Workbench on 0/N, and supports retry & dismiss', async () => {
    const activeCaptureTabIds = new Set<number>();
    const executedTabs: number[] = [];
    const openedWorkbench: unknown[] = [];
    let isDiscarded = true;

    const controller = createBatchCaptureController({
      activeCaptureTabIds,
      createBatchId: () => 'batch-fail',
      now: () => 1_700_000_000_000,
      getTab: async (tabId) =>
        tabId === 20
          ? { id: 20, title: '休眠页', url: 'https://sleep.test', discarded: isDiscarded }
          : undefined,
      executeCaptureScript: async (tabId) => {
        executedTabs.push(tabId);
      },
      sendRunCapture: async (tabId) => {
        await controller.handleTabUploadSaveCapture(tabId, makeRecord('cap-retried', '唤醒页'));
        return { ok: true, captureId: 'cap-retried' };
      },
      saveCapture: async () => undefined,
      refreshContextMenus: async () => undefined,
      openWorkbench: async (captureId) => {
        openedWorkbench.push(captureId);
      },
      setBadgeText: async () => undefined,
      broadcast: () => undefined,
      loadPersistedState: async () => createEmptyBatchState(),
      savePersistedState: async () => undefined,
    });

    await controller.startBatch([20, 21]);
    await controller.waitForIdle();

    expect(executedTabs).toEqual([]);
    expect(openedWorkbench).toEqual([]);

    const afterFail = await controller.getState();
    expect(afterFail.status).toBe('done');
    expect(afterFail.items[0]?.status).toBe('error');
    expect(afterFail.items[0]?.error).toContain('休眠');
    expect(afterFail.items[1]?.status).toBe('error');
    expect(afterFail.items[1]?.error).toContain('关闭');

    // 移除已关闭条目 1，再唤醒并重试条目 0
    await controller.dismissItem(1);
    isDiscarded = false;
    await controller.retryItem(0);
    await controller.waitForIdle();

    const afterRetry = await controller.getState();
    expect(afterRetry.items).toHaveLength(1);
    expect(afterRetry.items[0]?.status).toBe('done');
    expect(afterRetry.items[0]?.captureId).toBe('cap-retried');
    // 单条重试不抢焦点打开工作台
    expect(openedWorkbench).toEqual([]);

    // 删除该条目后批次状态自动归位 idle
    await controller.handleCaptureDeleted('cap-retried');
    expect((await controller.getState()).status).toBe('idle');
  });

  it('auto-resets older pinned merged batch when a new batch reaches >=2 via retryItem', async () => {
    const activeCaptureTabIds = new Set<number>();
    const events: string[] = [];
    let secondTabDiscarded = true;

    const controller = createBatchCaptureController({
      activeCaptureTabIds,
      createBatchId: () => 'batch-retry-2',
      now: () => 1_700_000_000_000,
      getTab: async (tabId) =>
        tabId === 30
          ? { id: 30, title: '页面 A', url: 'https://a.test', discarded: false }
          : { id: 31, title: '页面 B', url: 'https://b.test', discarded: secondTabDiscarded },
      executeCaptureScript: async () => undefined,
      sendRunCapture: async (tabId) => {
        const capId = `cap-${tabId}`;
        await controller.handleTabUploadSaveCapture(tabId, makeRecord(capId, `页面 ${tabId}`));
        return { ok: true, captureId: capId };
      },
      saveCapture: async () => undefined,
      clearPinnedMergedBatch: async () => {
        events.push('clearPinned');
      },
      refreshContextMenus: async () => {
        events.push('refreshMenus');
      },
      openWorkbench: async () => undefined,
      setBadgeText: async () => undefined,
      broadcast: () => undefined,
      loadPersistedState: async () => createEmptyBatchState(),
      savePersistedState: async () => undefined,
    });

    // 首轮仅 1/2 成功，不应清掉旧固定批次
    await controller.startBatch([30, 31]);
    await controller.waitForIdle();
    expect(events).not.toContain('clearPinned');

    // 唤醒第 2 个标签页并重试达到 2/2 后，自动清掉旧固定批次并随后刷新右键菜单
    secondTabDiscarded = false;
    await controller.retryItem(1);
    await controller.waitForIdle();

    const clearIndex = events.indexOf('clearPinned');
    expect(clearIndex).toBeGreaterThanOrEqual(0);
    expect(events.lastIndexOf('refreshMenus')).toBeGreaterThan(clearIndex);

    // 再次只读/无新批次时不重复清理
    expect(events.filter((e) => e === 'clearPinned')).toHaveLength(1);
  });

  it('clears persisted batch state when all captures are cleared from Settings', async () => {
    let persisted: BatchCaptureState = {
      batchId: 'b-done',
      createdAt: Date.now(),
      status: 'done',
      items: [
        {
          tabId: 1,
          batchIndex: 0,
          title: 'A',
          url: 'https://a.test',
          status: 'done',
          captureId: 'c1',
        },
      ],
    };

    const controller = createBatchCaptureController({
      activeCaptureTabIds: new Set<number>(),
      loadPersistedState: async () => persisted,
      savePersistedState: async (next) => {
        persisted = next;
      },
      broadcast: () => undefined,
      setBadgeText: async () => undefined,
    });

    await controller.handleAllCapturesCleared();
    expect((await controller.getState()).status).toBe('idle');
    expect(persisted.status).toBe('idle');
    expect(persisted.items).toEqual([]);
  });

  it('validates >=2 items on SET_PINNED_MERGED_BATCH and clears stale pinned ids on GET', async () => {
    const store: Record<string, unknown> = {};
    vi.stubGlobal('browser', {
      storage: {
        local: {
          get: vi.fn(async (key: string) => ({ [key]: store[key] })),
          set: vi.fn(async (patch: Record<string, unknown>) => {
            Object.assign(store, patch);
          }),
          remove: vi.fn(async (key: string) => {
            delete store[key];
          }),
        },
      },
    });

    await expect(
      setValidatedPinnedMergedBatch('batch-small', async () => [{ id: '1' }]),
    ).rejects.toThrow('不足 2 张有效长图');
    expect(store[PINNED_MERGED_BATCH_STORAGE_KEY]).toBeUndefined();

    expect(
      await setValidatedPinnedMergedBatch('batch-ok', async () => [{ id: '1' }, { id: '2' }]),
    ).toBe('batch-ok');
    expect(await getResolvedPinnedMergedBatchId(async () => [{ id: '1' }, { id: '2' }])).toBe(
      'batch-ok',
    );

    // 失效时自动清空并返回 null
    expect(await getResolvedPinnedMergedBatchId(async () => [{ id: '1' }])).toBeNull();
    expect(store[PINNED_MERGED_BATCH_STORAGE_KEY]).toBeUndefined();
  });

  it('recovers interrupted running batch state cleanly after Service Worker restart', () => {
    const { state, recovered } = recoverInterruptedBatchState({
      batchId: 'b-sw',
      createdAt: Date.now(),
      status: 'running',
      items: [
        {
          tabId: 1,
          batchIndex: 0,
          title: 'A',
          url: 'https://a.test',
          status: 'done',
          captureId: 'c0',
        },
        { tabId: 2, batchIndex: 1, title: 'B', url: 'https://b.test', status: 'capturing' },
        { tabId: 3, batchIndex: 2, title: 'C', url: 'https://c.test', status: 'queued' },
      ],
    });

    expect(recovered).toBe(true);
    expect(state.status).toBe('done');
    expect(state.items[0]?.status).toBe('done');
    expect(state.items[1]?.status).toBe('error');
    expect(state.items[2]?.status).toBe('error');
  });
});

describe('background tab helpers', () => {
  it('filters current window tabs to capturable http/https pages and preserves tab flags', async () => {
    vi.stubGlobal('browser', {
      tabs: {
        query: vi.fn(async () => [
          { id: 1, title: '设置', url: 'chrome://settings', active: false, highlighted: false },
          {
            id: 2,
            title: '商店',
            url: 'https://chromewebstore.google.com/detail/xyz',
            active: false,
            highlighted: false,
          },
          {
            id: 3,
            title: '文档页',
            url: 'https://docs.example.com/a',
            favIconUrl: 'https://docs.example.com/favicon.ico',
            active: true,
            highlighted: true,
            discarded: false,
          },
          {
            id: 4,
            title: '休眠页',
            url: 'http://blog.example.com/b',
            active: false,
            highlighted: true,
            discarded: true,
          },
        ]),
      },
    });

    const tabs = await listCapturableTabsInCurrentWindow();
    expect(tabs).toEqual([
      {
        id: 3,
        title: '文档页',
        url: 'https://docs.example.com/a',
        favIconUrl: 'https://docs.example.com/favicon.ico',
        active: true,
        highlighted: true,
        discarded: false,
      },
      {
        id: 4,
        title: '休眠页',
        url: 'http://blog.example.com/b',
        active: false,
        highlighted: true,
        discarded: true,
      },
    ]);
  });

  it('reuses open workbench tab via runtime WORKBENCH_SELECT_CAPTURE ack without reloading, and handles fallback/creation', async () => {
    const runtimeSendMessage = vi.fn(async () => ({ ok: true, handledBy: 'workbench' }));
    const updateTab = vi.fn(async () => undefined);
    const updateWindow = vi.fn(async () => undefined);
    const createTab = vi.fn(async () => undefined);
    let openTabs: Array<{ id: number; windowId: number; url: string; discarded?: boolean }> = [
      { id: 99, windowId: 7, url: 'chrome-extension://ext-id/workbench.html?id=old' },
    ];

    vi.stubGlobal('browser', {
      runtime: {
        getURL: (path: string) => `chrome-extension://ext-id${path}`,
        sendMessage: runtimeSendMessage,
      },
      tabs: {
        query: vi.fn(async () => openTabs),
        update: updateTab,
        create: createTab,
      },
      windows: {
        update: updateWindow,
      },
    });

    await openOrFocusWorkbench('cap-new', { reason: 'batch-complete' });
    expect(runtimeSendMessage).toHaveBeenCalledWith({
      type: 'WORKBENCH_SELECT_CAPTURE',
      captureId: 'cap-new',
      reason: 'batch-complete',
    });
    // 收到 workbench ack 后不传 url，避免重载已有工作台标签页
    expect(updateTab).toHaveBeenCalledWith(99, { active: true });
    expect(updateWindow).toHaveBeenCalledWith(7, { focused: true });
    expect(createTab).not.toHaveBeenCalled();

    // 当未收到 ack 且为 manual 切换时，回退到更新 URL
    runtimeSendMessage.mockResolvedValueOnce(undefined as never);
    await openOrFocusWorkbench('cap-fallback', { reason: 'manual' });
    expect(updateTab).toHaveBeenCalledWith(99, {
      url: 'chrome-extension://ext-id/workbench.html?id=cap-fallback',
      active: true,
    });

    // 不存在已打开工作台时新建标签页（支持无 captureId 提前进入）
    openTabs = [];
    await openOrFocusWorkbench();
    expect(createTab).toHaveBeenCalledWith({
      url: 'chrome-extension://ext-id/workbench.html',
      active: true,
    });
  });
});
