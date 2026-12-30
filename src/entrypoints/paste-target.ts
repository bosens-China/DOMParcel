import { base64ToBytes } from '@/lib/html-capture-utils';
import { isValidImageExportFormat } from '@/lib/image-format';
import { injectFilesIntoPage } from '@/lib/paste-injector';
import { resolveCompatiblePasteFormat } from '@/lib/paste-targets';

declare global {
  interface Window {
    __DOMPARCEL_PASTE_TARGET_BOUND__?: boolean;
  }
}

type ToastTone = 'info' | 'success' | 'error';

interface IncomingFileBuffer {
  name: string;
  mimeType: string;
  chunks: Uint8Array<ArrayBuffer>[];
}

const TOAST_HOST_ID = 'domparcel-page-toast-host';
let toastDismissTimer: number | null = null;

function showPageToast(message: string, tone: ToastTone = 'info', durationMs = 3200): void {
  const mountRoot = document.body ?? document.documentElement;
  if (!mountRoot) return;

  const existingHost = document.getElementById(TOAST_HOST_ID);
  const host = existingHost ?? document.createElement('div');

  if (!existingHost) {
    host.id = TOAST_HOST_ID;
    host.setAttribute('data-capture', 'exclude');
    host.style.position = 'fixed';
    host.style.top = '16px';
    host.style.right = '16px';
    host.style.zIndex = '2147483647';
    host.style.pointerEvents = 'none';
    mountRoot.appendChild(host);
  }

  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  const accent = tone === 'success' ? '#10b981' : tone === 'error' ? '#ef4444' : '#3b82f6';
  const badgeText = tone === 'success' ? '✓' : tone === 'error' ? '!' : '⋯';

  const style = document.createElement('style');
  style.textContent = `
    :host {
      all: initial;
    }
    .toast {
      display: flex;
      align-items: center;
      gap: 8px;
      max-width: 360px;
      padding: 10px 14px;
      border-radius: 10px;
      background: rgba(18, 18, 22, 0.92);
      color: #f8fafc;
      font: 500 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.28);
      border: 1px solid rgba(255, 255, 255, 0.12);
      backdrop-filter: blur(8px);
    }
    .dot {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 18px;
      height: 18px;
      border-radius: 999px;
      background: ${accent};
      color: #ffffff;
      font-size: 11px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .text {
      word-break: break-word;
    }
  `;

  const box = document.createElement('div');
  box.className = 'toast';

  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.textContent = badgeText;

  const text = document.createElement('span');
  text.className = 'text';
  text.textContent = message;

  box.append(dot, text);
  // 使用 replaceChildren 而非 innerHTML，兼容 Google AI Studio / Gemini 的 Trusted Types CSP
  shadow.replaceChildren(style, box);

  if (toastDismissTimer !== null) {
    window.clearTimeout(toastDismissTimer);
    toastDismissTimer = null;
  }

  if (durationMs > 0) {
    toastDismissTimer = window.setTimeout(() => {
      toastDismissTimer = null;
      host.remove();
    }, durationMs);
  }
}

export default defineUnlistedScript(() => {
  if (window.__DOMPARCEL_PASTE_TARGET_BOUND__) {
    return;
  }
  window.__DOMPARCEL_PASTE_TARGET_BOUND__ = true;

  browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return undefined;
    const msg = message as {
      type?: unknown;
      text?: unknown;
      tone?: unknown;
      durationMs?: unknown;
      preferredFormat?: unknown;
      sliceCount?: unknown;
    };
    if (msg.type === 'DOMPARCEL_PAGE_TOAST' && typeof msg.text === 'string') {
      const tone: ToastTone = msg.tone === 'success' || msg.tone === 'error' ? msg.tone : 'info';
      const durationMs = typeof msg.durationMs === 'number' ? msg.durationMs : 3200;
      showPageToast(msg.text, tone, durationMs);
      return undefined;
    }
    if (msg.type === 'DOMPARCEL_PROBE_PASTE_FORMAT') {
      const preferred = isValidImageExportFormat(msg.preferredFormat)
        ? msg.preferredFormat
        : 'webp';
      const sliceCount = typeof msg.sliceCount === 'number' ? msg.sliceCount : 1;
      const format = resolveCompatiblePasteFormat(document, preferred, sliceCount);
      sendResponse({ ok: true, format });
      return undefined;
    }
    return undefined;
  });

  browser.runtime.onConnect.addListener((port) => {
    if (port.name !== 'domparcel-paste-files') return;

    const buffers: IncomingFileBuffer[] = [];
    let current: IncomingFileBuffer | null = null;
    let disconnected = false;
    let aborted = false;
    let finished = false;

    const safePost = (payload: Record<string, unknown>) => {
      if (disconnected) return;
      try {
        port.postMessage(payload);
      } catch {
        // 端口提前关闭时静默忽略
      }
    };

    const failStream = (error: string) => {
      aborted = true;
      buffers.length = 0;
      current = null;
      safePost({ ok: false, error });
    };

    port.onDisconnect.addListener(() => {
      disconnected = true;
      aborted = true;
      buffers.length = 0;
      current = null;
    });

    port.onMessage.addListener((raw: unknown) => {
      if (aborted || finished) return;
      if (!raw || typeof raw !== 'object' || !('kind' in raw)) return;
      const msg = raw as Record<string, unknown>;

      if (msg.kind === 'file-start') {
        if (typeof msg.name !== 'string' || typeof msg.mimeType !== 'string') {
          failStream('粘贴的文件信息无效。');
          return;
        }
        current = { name: msg.name, mimeType: msg.mimeType, chunks: [] };
        buffers.push(current);
        return;
      }

      if (msg.kind === 'file-chunk') {
        if (!current || typeof msg.base64 !== 'string') {
          failStream('粘贴文件传输异常，请重试。');
          return;
        }
        try {
          current.chunks.push(base64ToBytes(msg.base64));
        } catch {
          failStream('粘贴文件传输异常，请重试。');
        }
        return;
      }

      if (msg.kind === 'done') {
        finished = true;
        const files = buffers.map(
          (item) => new File(item.chunks, item.name, { type: item.mimeType }),
        );
        buffers.length = 0;
        current = null;

        void injectFilesIntoPage(document, files)
          .then((result) => {
            safePost(result);
          })
          .catch((error) => {
            const errMsg = error instanceof Error ? error.message : '粘贴文件到当前输入框失败。';
            safePost({ ok: false, error: errMsg });
          });
      }
    });
  });
});
