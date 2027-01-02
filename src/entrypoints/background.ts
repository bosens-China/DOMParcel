import {
  notifyTabToast,
  pasteBatchMergedPdfToTab,
  pasteCaptureToTab,
} from '@/lib/background-paste';
import {
  broadcastBackgroundMessage,
  CHROME_SHORTCUTS_URL,
  formatCaptureError,
  listCapturableTabsInCurrentWindow,
  openOrFocusWorkbench,
  openSettingsTab,
  openShortcutsSettingsTab,
} from '@/lib/background-tabs';
import { createBatchCaptureController } from '@/lib/batch-capture';
import {
  getResolvedPinnedMergedBatchId,
  setValidatedPinnedMergedBatch,
} from '@/lib/batch-state-utils';
import { handleCaptureUploadPort } from '@/lib/capture-upload';
import { parseContextMenuAction, refreshContextMenus } from '@/lib/context-menus';
import { assertCapturableUrl, isSafeHttpUrl } from '@/lib/html-capture-utils';
import { handleProxyFetch } from '@/lib/proxy-fetch';
import { clearAllCaptures, deleteCapture, pruneExpiredCaptures, saveCapture } from '@/lib/storage';
import type {
  CaptureProgress,
  PastePayloadMode,
  ProxyFetchResponse,
  RuntimeRequest,
  RuntimeResponse,
  SettingsTabId,
} from '@/lib/types';

let activeProgress: CaptureProgress = { status: 'idle' };
let activeSingleCaptureTabId: number | null = null;
const activeCaptureTabIds = new Set<number>();

const batchController = createBatchCaptureController({
  activeCaptureTabIds,
});

async function runCaptureForActiveTab(explicitTab?: {
  id?: number;
  url?: string;
}): Promise<string> {
  if (activeSingleCaptureTabId !== null) {
    throw new Error('正在生成长图，请稍候片刻…');
  }

  const activeTab =
    explicitTab && typeof explicitTab.id === 'number'
      ? explicitTab
      : (await browser.tabs.query({ active: true, currentWindow: true }))[0];
  if (!activeTab || typeof activeTab.id !== 'number') {
    throw new Error('未检测到当前活动标签页。');
  }

  assertCapturableUrl(activeTab.url);

  if (activeCaptureTabIds.has(activeTab.id)) {
    throw new Error('当前页面正在批量生成中，请稍候片刻…');
  }

  activeSingleCaptureTabId = activeTab.id;
  activeCaptureTabIds.add(activeTab.id);
  activeProgress = { status: 'capturing', message: '正在准备生成长图…' };

  try {
    await browser.scripting.executeScript({
      target: { tabId: activeTab.id },
      files: ['/html-capture.js'],
    });

    const result = (await browser.tabs.sendMessage(activeTab.id, {
      type: 'RUN_HTML_CAPTURE',
    })) as { ok: true; captureId: string } | { ok: false; error: string } | undefined;

    if (!result?.ok) {
      throw new Error(result?.error ?? '生成长图失败，请刷新页面后重试。');
    }

    activeProgress = { status: 'done', message: '长图已生成' };
    return result.captureId;
  } catch (error) {
    const message = formatCaptureError(error);
    activeProgress = { status: 'error', message };
    throw new Error(message);
  } finally {
    activeCaptureTabIds.delete(activeTab.id);
    activeSingleCaptureTabId = null;
  }
}

function respondAsync(
  promise: Promise<RuntimeResponse>,
  fallbackError: string,
  sendResponse: (response: RuntimeResponse) => void,
): true {
  void promise
    .then((res) => sendResponse(res))
    .catch((error) =>
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : fallbackError,
      }),
    );
  return true;
}

async function notifyCapturesChanged(
  reason: 'deleted' | 'cleared' | 'batch-updated',
  extra?: { captureId?: string; batchId?: string },
): Promise<void> {
  await refreshContextMenus();
  broadcastBackgroundMessage({ type: 'CAPTURES_CHANGED', reason, ...extra });
}

async function resolveCommandTab(tab?: { id?: number; url?: string }) {
  if (tab && typeof tab.id === 'number') return tab;
  return (await browser.tabs.query({ active: true, currentWindow: true }))[0];
}

export default defineBackground(() => {
  const syncOnLifecycle = () => {
    void batchController.getState().catch(() => undefined);
    void pruneExpiredCaptures()
      .catch(() => 0)
      .finally(() => void refreshContextMenus());
  };

  browser.runtime.onStartup.addListener(syncOnLifecycle);
  browser.runtime.onInstalled.addListener(syncOnLifecycle);

  browser.contextMenus.onClicked.addListener((info, tab) => {
    const targetUrl = tab?.url ?? info.pageUrl;
    const action = parseContextMenuAction(info.menuItemId);
    if (!action) return;

    if (action.kind === 'capture') {
      void runCaptureForActiveTab(tab ? { id: tab.id, url: targetUrl } : undefined).catch((err) => {
        const message = err instanceof Error ? err.message : '生成长图失败，请重试。';
        if (typeof tab?.id === 'number') void notifyTabToast(tab.id, message, 'error', 4200);
        console.error('[DOMParcel] Context menu capture failed:', err);
      });
      return;
    }

    if (action.kind === 'paste-batch-pdf') {
      void pasteBatchMergedPdfToTab(tab?.id, targetUrl, action.batchId);
      return;
    }

    void pasteCaptureToTab(tab?.id, targetUrl, action.mode, action.captureId);
  });

  browser.commands.onCommand.addListener((command, tab) => {
    if (command === 'capture-full-page') {
      void (async () => {
        const targetTab = await resolveCommandTab(tab);
        try {
          if (
            activeSingleCaptureTabId === null &&
            typeof targetTab?.id === 'number' &&
            isSafeHttpUrl(targetTab.url)
          ) {
            await notifyTabToast(targetTab.id, '正在生成长图…', 'info', 30_000);
          }
          await runCaptureForActiveTab(
            typeof targetTab?.id === 'number'
              ? { id: targetTab.id, url: targetTab.url }
              : undefined,
          );
          if (typeof targetTab?.id === 'number') {
            void notifyTabToast(targetTab.id, '长图已生成，正在打开工作台', 'success', 2000);
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : '生成长图失败，请重试。';
          if (typeof targetTab?.id === 'number') {
            await notifyTabToast(targetTab.id, message, 'error', 4200);
          }
          console.error('[DOMParcel] Shortcut capture failed:', err);
        }
      })().catch((err) => console.error('[DOMParcel] Shortcut capture failed:', err));
      return;
    }

    if (command === 'paste-latest-slices' || command === 'paste-latest-pdf') {
      const mode: PastePayloadMode = command === 'paste-latest-pdf' ? 'pdf' : 'slices';
      void resolveCommandTab(tab)
        .then((targetTab) => pasteCaptureToTab(targetTab?.id, targetTab?.url, mode))
        .catch((err) => console.error('[DOMParcel] Shortcut paste failed:', err));
    }
  });

  browser.runtime.onConnect.addListener((port) => {
    const senderTabId = port.sender?.tab?.id;

    handleCaptureUploadPort(port, {
      onSaving: () => {
        if (batchController.handleTabUploadSaving(senderTabId)) return;
        if (activeSingleCaptureTabId !== null && senderTabId === activeSingleCaptureTabId) {
          activeProgress = { status: 'saving', message: '正在保存到本地工作台…' };
        }
      },
      onSaveCapture: async (record) => {
        const batchResult = await batchController.handleTabUploadSaveCapture(senderTabId, record);
        if (batchResult.handled) return;
        if (activeSingleCaptureTabId === null || senderTabId !== activeSingleCaptureTabId) {
          throw new Error('长图任务已超时或已结束，请重新生成。');
        }
        try {
          await saveCapture(record);
          activeProgress = { status: 'done', message: '长图已生成' };
          broadcastBackgroundMessage({
            type: 'CAPTURES_CHANGED',
            reason: 'saved',
            captureId: record.id,
          });
          await Promise.allSettled([
            refreshContextMenus(),
            openOrFocusWorkbench(record.id, { reason: 'single-capture' }),
          ]);
        } catch (error) {
          activeProgress = {
            status: 'error',
            message: error instanceof Error ? error.message : '保存长图失败，请重试。',
          };
          throw error;
        }
      },
    });
  });

  browser.runtime.onMessage.addListener(
    (
      message: unknown,
      sender,
      sendResponse: (response: RuntimeResponse | ProxyFetchResponse) => void,
    ): true | undefined => {
      if (!message || typeof message !== 'object' || !('type' in message)) {
        return undefined;
      }

      const req = message as Partial<RuntimeRequest>;

      if (req.type === 'GET_CAPTURE_STATUS') {
        sendResponse({ ok: true, progress: activeProgress });
        return undefined;
      }

      if (req.type === 'REPORT_CAPTURE_PROGRESS' && typeof req.message === 'string') {
        if (!batchController.handleTabProgress(sender.tab?.id, req.message)) {
          if (activeSingleCaptureTabId !== null && sender.tab?.id === activeSingleCaptureTabId) {
            activeProgress = { status: 'capturing', message: req.message };
          }
        }
        sendResponse({ ok: true });
        return undefined;
      }

      if (req.type === 'PROXY_FETCH_ASSET' && typeof req.url === 'string') {
        const senderTabId = sender.tab?.id;
        if (typeof senderTabId !== 'number' || !activeCaptureTabIds.has(senderTabId)) {
          sendResponse({ ok: false, error: '当前没有进行中的长图任务，无法加载资源。' });
          return undefined;
        }
        void handleProxyFetch(req.url).then((res) => sendResponse(res));
        return true;
      }

      switch (req.type) {
        case 'REFRESH_CONTEXT_MENUS':
          return respondAsync(
            refreshContextMenus().then(() => ({ ok: true as const })),
            '刷新右键菜单失败。',
            sendResponse,
          );
        case 'LIST_CAPTURABLE_TABS':
          return respondAsync(
            listCapturableTabsInCurrentWindow().then((tabs) => ({ ok: true as const, tabs })),
            '读取当前窗口标签页失败。',
            sendResponse,
          );
        case 'GET_BATCH_STATE':
          return respondAsync(
            batchController.getState().then((batchState) => ({ ok: true as const, batchState })),
            '读取批量任务状态失败。',
            sendResponse,
          );
        case 'START_BATCH_CAPTURE':
          if (!Array.isArray(req.tabIds)) return undefined;
          return respondAsync(
            batchController
              .startBatch(req.tabIds)
              .then((batchState) => ({ ok: true as const, batchState })),
            '启动批量生成失败，请重试。',
            sendResponse,
          );
        case 'RETRY_BATCH_ITEM':
          if (typeof req.batchIndex !== 'number') return undefined;
          return respondAsync(
            batchController
              .retryItem(req.batchIndex)
              .then((batchState) => ({ ok: true as const, batchState })),
            '重试失败条目失败。',
            sendResponse,
          );
        case 'DISMISS_BATCH_ITEM':
          if (typeof req.batchIndex !== 'number') return undefined;
          return respondAsync(
            batchController
              .dismissItem(req.batchIndex)
              .then((batchState) => ({ ok: true as const, batchState })),
            '移除条目失败。',
            sendResponse,
          );
        case 'GET_PINNED_MERGED_BATCH':
          return respondAsync(
            getResolvedPinnedMergedBatchId().then((batchId) => ({ ok: true as const, batchId })),
            '读取已选批次失败。',
            sendResponse,
          );
        case 'SET_PINNED_MERGED_BATCH':
          if (req.batchId !== null && typeof req.batchId !== 'string') return undefined;
          return respondAsync(
            setValidatedPinnedMergedBatch(req.batchId ?? null).then(async (batchId) => {
              await notifyCapturesChanged('batch-updated', batchId ? { batchId } : undefined);
              return { ok: true as const, batchId };
            }),
            '更新右键合并 PDF 批次失败，请重试。',
            sendResponse,
          );
        case 'DELETE_CAPTURE': {
          if (typeof req.captureId !== 'string') return undefined;
          const captureId = req.captureId;
          return respondAsync(
            deleteCapture(captureId)
              .then(() => batchController.handleCaptureDeleted(captureId))
              .then(() => notifyCapturesChanged('deleted', { captureId }))
              .then(() => ({ ok: true as const, captureId })),
            '删除长图失败，请重试。',
            sendResponse,
          );
        }
        case 'CLEAR_ALL_CAPTURES':
          return respondAsync(
            clearAllCaptures()
              .then(() => batchController.handleAllCapturesCleared())
              .then(() => notifyCapturesChanged('cleared'))
              .then(() => ({ ok: true as const })),
            '清空全部缓存失败，请重试。',
            sendResponse,
          );
        case 'OPEN_SETTINGS': {
          const tab: SettingsTabId = req.tab === 'about' ? 'about' : 'general';
          return respondAsync(
            openSettingsTab(tab).then(() => ({ ok: true as const })),
            '无法打开设置页。',
            sendResponse,
          );
        }
        case 'OPEN_SHORTCUTS_SETTINGS':
          return respondAsync(
            openShortcutsSettingsTab().then(() => ({ ok: true as const })),
            `无法自动打开快捷键设置，请手动在地址栏打开 ${CHROME_SHORTCUTS_URL}`,
            sendResponse,
          );
        case 'OPEN_WORKBENCH': {
          const captureId =
            typeof req.captureId === 'string' && req.captureId ? req.captureId : undefined;
          return respondAsync(
            openOrFocusWorkbench(captureId, { reason: 'manual', focus: req.focus }).then(() => ({
              ok: true as const,
            })),
            '无法打开工作台。',
            sendResponse,
          );
        }
        case 'CAPTURE_ACTIVE_TAB':
          return respondAsync(
            runCaptureForActiveTab().then((captureId) => ({
              ok: true as const,
              captureId,
              progress: activeProgress,
            })),
            '生成长图失败，请重试。',
            sendResponse,
          );
        default:
          return undefined;
      }
    },
  );
});
