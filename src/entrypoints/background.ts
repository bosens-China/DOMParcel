import { assertCapturableUrl, base64ToBytes, bytesToBase64 } from '@/lib/html-capture-utils';
import { pruneExpiredCaptures, saveCapture } from '@/lib/storage';
import type {
  CaptureProgress,
  ProxyFetchResponse,
  RuntimeRequest,
  RuntimeResponse,
  SettingsTabId,
} from '@/lib/types';

interface UploadStartMessage {
  kind: 'start';
  meta: {
    url: string;
    title: string;
    cssWidth: number;
    cssHeight: number;
    scale: number;
    pixelWidth: number;
    pixelHeight: number;
    warnings: string[];
  };
}

interface UploadPacketMessage {
  kind: 'packet';
  base64: string;
}

interface UploadEndMessage {
  kind: 'end';
}

type UploadPortMessage = UploadStartMessage | UploadPacketMessage | UploadEndMessage;

let activeProgress: CaptureProgress = {
  status: 'idle',
};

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

async function handleProxyFetch(url: string): Promise<ProxyFetchResponse> {
  try {
    const response = await fetch(url, {
      credentials: 'include',
      cache: 'force-cache',
    });
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: `HTTP ${response.status}`,
      };
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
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

async function runCaptureForActiveTab(): Promise<string> {
  if (isCapturing) {
    throw new Error('正在生成长截图，请稍候片刻...');
  }

  const [activeTab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!activeTab || typeof activeTab.id !== 'number') {
    throw new Error('未检测到当前活动标签页。');
  }

  assertCapturableUrl(activeTab.url);

  isCapturing = true;
  activeProgress = {
    status: 'capturing',
    message: '正在准备 HTML 渲染引擎...',
  };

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

    activeProgress = {
      status: 'done',
      message: '长截图已生成',
    };

    await openWorkbenchTab(result.captureId);
    return result.captureId;
  } catch (error) {
    const message = error instanceof Error ? error.message : '生成长截图失败，请重试。';
    activeProgress = {
      status: 'error',
      message,
    };
    throw error;
  } finally {
    isCapturing = false;
  }
}

export default defineBackground(() => {
  browser.runtime.onStartup.addListener(() => {
    void pruneExpiredCaptures().catch(() => undefined);
  });

  browser.runtime.onInstalled.addListener(() => {
    void pruneExpiredCaptures().catch(() => undefined);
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

    let meta: UploadStartMessage['meta'] | null = null;
    const packets: Uint8Array[] = [];

    port.onMessage.addListener((raw: unknown) => {
      if (!raw || typeof raw !== 'object' || !('kind' in raw)) return;
      const msg = raw as UploadPortMessage;

      if (msg.kind === 'start') {
        meta = msg.meta;
        packets.length = 0;
        return;
      }

      if (msg.kind === 'packet') {
        packets.push(base64ToBytes(msg.base64));
        return;
      }

      if (msg.kind === 'end') {
        if (!meta) {
          port.postMessage({ ok: false, error: '缺少截图元数据。' });
          return;
        }
        const captureId = crypto.randomUUID();
        const blobParts = packets.map((packet) => new Uint8Array(packet));
        const imageBlob = new Blob(blobParts, { type: 'image/png' });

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
          .then(() => {
            port.postMessage({ ok: true, captureId });
          })
          .catch((error) => {
            port.postMessage({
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

      const req = message as RuntimeRequest;

      if (req.type === 'GET_CAPTURE_STATUS') {
        sendResponse({ ok: true, progress: activeProgress });
        return undefined;
      }

      if (req.type === 'REPORT_CAPTURE_PROGRESS') {
        if (isCapturing) {
          activeProgress = { status: 'capturing', message: req.message };
        }
        sendResponse({ ok: true });
        return undefined;
      }

      if (req.type === 'PROXY_FETCH_ASSET') {
        void handleProxyFetch(req.url).then((res) => sendResponse(res));
        return true;
      }

      if (req.type === 'OPEN_SETTINGS') {
        void openSettingsTab(req.tab)
          .then(() => sendResponse({ ok: true }))
          .catch((error) =>
            sendResponse({
              ok: false,
              error: error instanceof Error ? error.message : '无法打开设置页。',
            }),
          );
        return true;
      }

      if (req.type === 'OPEN_WORKBENCH') {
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
