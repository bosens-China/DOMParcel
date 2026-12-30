import { notifyTabToast, pasteCaptureToTab } from '@/lib/background-paste';
import { handleCaptureUploadPort } from '@/lib/capture-upload';
import { parseContextMenuAction, refreshContextMenus } from '@/lib/context-menus';
import { assertCapturableUrl, bytesToBase64, isSafeHttpUrl } from '@/lib/html-capture-utils';
import { pruneExpiredCaptures, saveCapture } from '@/lib/storage';
import type {
  CaptureProgress,
  PastePayloadMode,
  ProxyFetchResponse,
  RuntimeRequest,
  RuntimeResponse,
  SettingsTabId,
} from '@/lib/types';

const PROXY_TIMEOUT_MS = 15_000;
const MAX_PROXY_ASSET_BYTES = 20 * 1024 * 1024;
const CHROME_SHORTCUTS_URL = 'chrome://extensions/shortcuts';
const SHORTCUTS_TAB_URL_PATTERN =
  /^(?:chrome|edge|brave):\/\/extensions\/shortcuts\/?(?:[?#].*)?$/i;

let activeProgress: CaptureProgress = { status: 'idle' };
let isCapturing = false;
let activeCaptureTabId: number | null = null;

async function openWorkbenchTab(captureId: string): Promise<void> {
  const url = browser.runtime.getURL(`/workbench.html?id=${encodeURIComponent(captureId)}`);
  await browser.tabs.create({ url });
}

async function openSettingsTab(tab: SettingsTabId = 'general'): Promise<void> {
  const targetUrl = browser.runtime.getURL(`/settings.html?tab=${encodeURIComponent(tab)}`);
  const basePrefix = browser.runtime.getURL('/settings.html');
  const existingTabs = await browser.tabs.query({});
  const matched = existingTabs.find((item) => item.url?.startsWith(basePrefix));

  if (matched?.id !== undefined) {
    await browser.tabs.update(matched.id, { url: targetUrl, active: true });
    if (matched.windowId !== undefined) {
      await browser.windows.update(matched.windowId, { focused: true });
    }
    return;
  }

  await browser.tabs.create({ url: targetUrl });
}

async function openShortcutsSettingsTab(): Promise<void> {
  const existingTabs = await browser.tabs.query({});
  const matched = existingTabs.find(
    (item) => typeof item.url === 'string' && SHORTCUTS_TAB_URL_PATTERN.test(item.url),
  );

  if (matched?.id !== undefined) {
    await browser.tabs.update(matched.id, { active: true });
    if (matched.windowId !== undefined) {
      await browser.windows.update(matched.windowId, { focused: true });
    }
    return;
  }

  await browser.tabs.create({ url: CHROME_SHORTCUTS_URL });
}

function formatCaptureError(error: unknown): string {
  const raw = error instanceof Error ? error.message : '';
  if (/cannot access|extensions gallery|restricted|missing host permission/i.test(raw)) {
    return '当前页面受浏览器安全策略限制，无法生成长图，请切换到普通网页后再试。';
  }
  if (/receiving end does not exist|could not establish connection/i.test(raw)) {
    return '页面尚未就绪或已刷新，请稍后重试。';
  }
  return raw || '生成长图失败，请重试。';
}

async function handleProxyFetch(url: string): Promise<ProxyFetchResponse> {
  if (!isSafeHttpUrl(url)) {
    return { ok: false, error: '仅支持加载 HTTP/HTTPS 资源' };
  }

  try {
    const response = await fetch(url, {
      credentials: 'include',
      cache: 'force-cache',
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    });
    if (!response.ok) {
      return { ok: false, status: response.status, error: `HTTP ${response.status}` };
    }

    const declaredLen = Number(response.headers.get('content-length') ?? 0);
    if (Number.isFinite(declaredLen) && declaredLen > MAX_PROXY_ASSET_BYTES) {
      return { ok: false, error: '单个资源体积超过 20 MB 限制' };
    }

    let bytes: Uint8Array;
    if (response.body) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          totalBytes += value.byteLength;
          if (totalBytes > MAX_PROXY_ASSET_BYTES) {
            await reader.cancel().catch(() => undefined);
            return { ok: false, error: '单个资源体积超过 20 MB 限制' };
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      bytes = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
    } else {
      bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength > MAX_PROXY_ASSET_BYTES) {
        return { ok: false, error: '单个资源体积超过 20 MB 限制' };
      }
    }

    const mimeType = response.headers.get('content-type') || 'application/octet-stream';
    return {
      ok: true,
      base64: bytesToBase64(bytes),
      mimeType,
      status: response.status,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : '网络请求失败',
    };
  }
}

async function runCaptureForActiveTab(explicitTab?: {
  id?: number;
  url?: string;
}): Promise<string> {
  if (isCapturing) {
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

  isCapturing = true;
  activeCaptureTabId = activeTab.id;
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
    isCapturing = false;
    activeCaptureTabId = null;
  }
}

export default defineBackground(() => {
  const syncMenusAfterPrune = () => {
    void pruneExpiredCaptures()
      .catch(() => 0)
      .finally(() => {
        void refreshContextMenus();
      });
  };

  browser.runtime.onStartup.addListener(syncMenusAfterPrune);
  browser.runtime.onInstalled.addListener(syncMenusAfterPrune);

  browser.contextMenus.onClicked.addListener((info, tab) => {
    const targetUrl = tab?.url ?? info.pageUrl;
    const action = parseContextMenuAction(info.menuItemId);
    if (!action) return;

    if (action.kind === 'capture') {
      void runCaptureForActiveTab(tab ? { id: tab.id, url: targetUrl } : undefined).catch((err) => {
        const message = err instanceof Error ? err.message : '生成长图失败，请重试。';
        if (typeof tab?.id === 'number') {
          void notifyTabToast(tab.id, message, 'error', 4200);
        }
        console.error('[DOMParcel] Context menu capture failed:', err);
      });
      return;
    }

    void pasteCaptureToTab(tab?.id, targetUrl, action.mode, action.captureId);
  });

  browser.commands.onCommand.addListener((command, tab) => {
    if (command === 'capture-full-page') {
      void (async () => {
        let targetTab = tab && typeof tab.id === 'number' ? tab : undefined;
        try {
          if (!targetTab) {
            targetTab = (await browser.tabs.query({ active: true, currentWindow: true }))[0];
          }
          if (!isCapturing && typeof targetTab?.id === 'number' && isSafeHttpUrl(targetTab.url)) {
            await notifyTabToast(targetTab.id, '正在生成长图…', 'info', 30_000);
          }
          await runCaptureForActiveTab(
            targetTab && typeof targetTab.id === 'number'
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
      })().catch((err) => {
        console.error('[DOMParcel] Shortcut capture failed:', err);
      });
      return;
    }

    if (command === 'paste-latest-slices' || command === 'paste-latest-pdf') {
      const mode: PastePayloadMode = command === 'paste-latest-pdf' ? 'pdf' : 'slices';
      void (async () => {
        const targetTab =
          tab && typeof tab.id === 'number'
            ? tab
            : (await browser.tabs.query({ active: true, currentWindow: true }))[0];
        await pasteCaptureToTab(targetTab?.id, targetTab?.url, mode);
      })().catch((err) => {
        console.error('[DOMParcel] Shortcut paste failed:', err);
      });
    }
  });

  browser.runtime.onConnect.addListener((port) => {
    handleCaptureUploadPort(port, {
      onSaving: () => {
        activeProgress = { status: 'saving', message: '正在保存到本地工作台…' };
      },
      onSaveCapture: async (record) => {
        try {
          await saveCapture(record);
          activeProgress = { status: 'done', message: '长图已生成' };
          await Promise.allSettled([refreshContextMenus(), openWorkbenchTab(record.id)]);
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
        if (isCapturing) {
          activeProgress = { status: 'capturing', message: req.message };
        }
        sendResponse({ ok: true });
        return undefined;
      }

      if (req.type === 'PROXY_FETCH_ASSET' && typeof req.url === 'string') {
        if (!isCapturing || sender.tab?.id !== activeCaptureTabId) {
          sendResponse({ ok: false, error: '当前没有进行中的长图任务，无法加载资源。' });
          return undefined;
        }
        void handleProxyFetch(req.url).then((res) => sendResponse(res));
        return true;
      }

      if (req.type === 'REFRESH_CONTEXT_MENUS') {
        void refreshContextMenus()
          .then(() => sendResponse({ ok: true }))
          .catch(() => sendResponse({ ok: false, error: '刷新右键菜单失败。' }));
        return true;
      }

      if (req.type === 'OPEN_SETTINGS') {
        const tab: SettingsTabId = req.tab === 'about' ? 'about' : 'general';
        void openSettingsTab(tab)
          .then(() => sendResponse({ ok: true }))
          .catch((error) =>
            sendResponse({
              ok: false,
              error: error instanceof Error ? error.message : '无法打开设置页。',
            }),
          );
        return true;
      }

      if (req.type === 'OPEN_SHORTCUTS_SETTINGS') {
        void openShortcutsSettingsTab()
          .then(() => sendResponse({ ok: true }))
          .catch(() =>
            sendResponse({
              ok: false,
              error: `无法自动打开快捷键设置，请手动在地址栏打开 ${CHROME_SHORTCUTS_URL}`,
            }),
          );
        return true;
      }

      if (req.type === 'OPEN_WORKBENCH' && typeof req.captureId === 'string') {
        void openWorkbenchTab(req.captureId)
          .then(() => sendResponse({ ok: true }))
          .catch((error) =>
            sendResponse({
              ok: false,
              error: error instanceof Error ? error.message : '无法打开工作台。',
            }),
          );
        return true;
      }

      if (req.type === 'CAPTURE_ACTIVE_TAB') {
        void runCaptureForActiveTab()
          .then((captureId) => sendResponse({ ok: true, captureId, progress: activeProgress }))
          .catch((error) =>
            sendResponse({
              ok: false,
              error: error instanceof Error ? error.message : '生成长图失败，请重试。',
            }),
          );
        return true;
      }

      return undefined;
    },
  );
});
