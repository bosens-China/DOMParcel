import {
  CONTEXT_MENU_CAPTURE_ID,
  CONTEXT_MENU_PASTE_LATEST_ID,
  notifyTabToast,
  parseHistoryMenuCaptureId,
  pasteCaptureSlicesToTab,
  refreshContextMenus,
} from '@/lib/background-paste';
import {
  assertCapturableUrl,
  base64ToBytes,
  bytesToBase64,
  isSafeHttpUrl,
} from '@/lib/html-capture-utils';
import { pruneExpiredCaptures, saveCapture } from '@/lib/storage';
import type {
  CaptureProgress,
  ProxyFetchResponse,
  RuntimeRequest,
  RuntimeResponse,
  SettingsTabId,
} from '@/lib/types';

interface UploadMeta {
  url: string;
  title: string;
  cssWidth: number;
  cssHeight: number;
  scale: number;
  pixelWidth: number;
  pixelHeight: number;
  warnings: string[];
}

const PROXY_TIMEOUT_MS = 15_000;
const MAX_PROXY_ASSET_BYTES = 20 * 1024 * 1024;

let activeProgress: CaptureProgress = { status: 'idle' };
let isCapturing = false;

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

function formatCaptureError(error: unknown): string {
  const raw = error instanceof Error ? error.message : '';
  if (/cannot access|extensions gallery|restricted|missing host permission/i.test(raw)) {
    return '当前页面受浏览器安全策略限制，无法注入截图脚本，请切换到普通网页后再试。';
  }
  if (/receiving end does not exist|could not establish connection/i.test(raw)) {
    return '页面尚未就绪或已刷新，请稍后重试。';
  }
  return raw || '生成长截图失败，请重试。';
}

async function handleProxyFetch(url: string): Promise<ProxyFetchResponse> {
  if (!isSafeHttpUrl(url)) {
    return { ok: false, error: '仅允许代理 HTTP/HTTPS 资源' };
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

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_PROXY_ASSET_BYTES) {
      return { ok: false, error: '单个资源体积超过 20 MB 限制' };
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
    throw new Error('正在生成长截图，请稍候片刻...');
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
  activeProgress = { status: 'capturing', message: '正在准备 HTML 渲染引擎...' };

  try {
    await browser.scripting.executeScript({
      target: { tabId: activeTab.id },
      files: ['/html-capture.js'],
    });

    const result = (await browser.tabs.sendMessage(activeTab.id, {
      type: 'RUN_HTML_CAPTURE',
    })) as { ok: true; captureId: string } | { ok: false; error: string } | undefined;

    if (!result?.ok) {
      throw new Error(result?.error ?? '基于 HTML 渲染长截图失败，请刷新页面后重试。');
    }

    activeProgress = { status: 'done', message: '长截图已生成' };
    return result.captureId;
  } catch (error) {
    const message = formatCaptureError(error);
    activeProgress = { status: 'error', message };
    throw new Error(message);
  } finally {
    isCapturing = false;
  }
}

function isValidUploadMeta(value: unknown): value is UploadMeta {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.url === 'string' &&
    typeof v.title === 'string' &&
    typeof v.cssWidth === 'number' &&
    typeof v.cssHeight === 'number' &&
    typeof v.scale === 'number' &&
    typeof v.pixelWidth === 'number' &&
    typeof v.pixelHeight === 'number' &&
    Array.isArray(v.warnings)
  );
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

    if (info.menuItemId === CONTEXT_MENU_CAPTURE_ID) {
      void runCaptureForActiveTab(tab ? { id: tab.id, url: targetUrl } : undefined).catch((err) => {
        const message = err instanceof Error ? err.message : '生成长截图失败，请重试。';
        if (typeof tab?.id === 'number') {
          void notifyTabToast(tab.id, message, 'error', 4200);
        }
        console.error('[DOMParcel] Context menu capture failed:', err);
      });
      return;
    }

    if (info.menuItemId === CONTEXT_MENU_PASTE_LATEST_ID) {
      void pasteCaptureSlicesToTab(tab?.id, targetUrl);
      return;
    }

    const historyCaptureId = parseHistoryMenuCaptureId(info.menuItemId);
    if (historyCaptureId) {
      void pasteCaptureSlicesToTab(tab?.id, targetUrl, historyCaptureId);
    }
  });

  browser.commands.onCommand.addListener((command) => {
    if (command === 'capture-full-page') {
      void runCaptureForActiveTab().catch((err) => {
        console.error('[DOMParcel] Shortcut capture failed:', err);
      });
    }
  });

  browser.runtime.onConnect.addListener((port) => {
    if (port.name !== 'domparcel-capture-upload') return;

    let meta: UploadMeta | null = null;
    let disconnected = false;
    let aborted = false;
    const packets: Uint8Array<ArrayBuffer>[] = [];

    const safePost = (payload: Record<string, unknown>) => {
      if (disconnected) return;
      try {
        port.postMessage(payload);
      } catch {
        // 标签页提前关闭时静默忽略
      }
    };

    const failUpload = (error: string) => {
      aborted = true;
      meta = null;
      packets.length = 0;
      safePost({ ok: false, error });
    };

    port.onDisconnect.addListener(() => {
      disconnected = true;
      aborted = true;
      packets.length = 0;
    });

    port.onMessage.addListener((raw: unknown) => {
      if (aborted) return;
      if (!raw || typeof raw !== 'object' || !('kind' in raw)) return;
      const msg = raw as Record<string, unknown>;

      if (msg.kind === 'start') {
        if (!isValidUploadMeta(msg.meta)) {
          failUpload('截图元数据格式无效。');
          return;
        }
        meta = msg.meta;
        packets.length = 0;
        return;
      }

      if (msg.kind === 'packet') {
        if (typeof msg.base64 !== 'string') {
          failUpload('截图数据包格式无效。');
          return;
        }
        try {
          packets.push(base64ToBytes(msg.base64));
        } catch {
          failUpload('截图数据包解码失败。');
        }
        return;
      }

      if (msg.kind === 'end') {
        if (!meta) {
          failUpload('缺少截图元数据。');
          return;
        }
        aborted = true;
        const captureId = crypto.randomUUID();
        const imageBlob = new Blob(packets, { type: 'image/png' });
        packets.length = 0;

        activeProgress = { status: 'saving', message: '正在保存到本地工作台...' };

        void saveCapture({
          id: captureId,
          url: meta.url,
          title: meta.title,
          capturedAt: Date.now(),
          cssWidth: meta.cssWidth,
          cssHeight: meta.cssHeight,
          scale: meta.scale,
          pixelWidth: meta.pixelWidth,
          pixelHeight: meta.pixelHeight,
          imageBlob,
          warnings: meta.warnings,
        })
          .then(async () => {
            await Promise.allSettled([refreshContextMenus(), openWorkbenchTab(captureId)]);
            safePost({ ok: true, captureId });
          })
          .catch((error) => {
            safePost({
              ok: false,
              error: error instanceof Error ? error.message : '保存长截图失败。',
            });
          });
      }
    });
  });

  browser.runtime.onMessage.addListener(
    (
      message: unknown,
      _sender,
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
              error: error instanceof Error ? error.message : '生成长截图失败，请重试。',
            }),
          );
        return true;
      }

      return undefined;
    },
  );
});
