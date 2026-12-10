import { snapdom } from '@zumer/snapdom';
import {
  base64ToBytes,
  bytesToBase64,
  isCrossOriginHttpUrl,
  readPngDimensions,
  resolveCaptureScale,
} from '@/lib/html-capture-utils';
import type { ProxyFetchResponse } from '@/lib/types';

declare global {
  interface Window {
    __DOMPARCEL_HTML_CAPTURE_BOUND__?: boolean;
  }
}

type CaptureMessageResult = { ok: true; captureId: string } | { ok: false; error: string };

const UPLOAD_PACKET_BYTES = 1_500_000;
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

let isRunningInTab = false;

function resolvePageBackgroundColor(): string {
  const bodyBg = document.body ? getComputedStyle(document.body).backgroundColor : '';
  if (bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)' && bodyBg !== 'transparent') {
    return bodyBg;
  }
  const htmlBg = getComputedStyle(document.documentElement).backgroundColor;
  if (htmlBg && htmlBg !== 'rgba(0, 0, 0, 0)' && htmlBg !== 'transparent') {
    return htmlBg;
  }
  return '#ffffff';
}

function reportProgress(message: string): void {
  void browser.runtime.sendMessage({ type: 'REPORT_CAPTURE_PROGRESS', message }).catch(() => {
    // 弹窗关闭时忽略进度上报失败
  });
}

function extractFetchUrl(input: unknown): string | null {
  if (typeof input === 'string') return input;
  if (input && typeof input === 'object') {
    if ('href' in input && typeof (input as { href?: unknown }).href === 'string') {
      return (input as { href: string }).href;
    }
    if ('url' in input && typeof (input as { url?: unknown }).url === 'string') {
      return (input as { url: string }).url;
    }
  }
  return null;
}

function extractFetchMethod(input: unknown, init?: RequestInit): string {
  if (init?.method) return init.method.toUpperCase();
  if (input && typeof input === 'object' && 'method' in input) {
    const method = (input as { method?: unknown }).method;
    if (typeof method === 'string') return method.toUpperCase();
  }
  return 'GET';
}

/**
 * 仅在当前隔离的扩展内容脚本环境中临时代理跨域 GET 请求到后台，
 * 让电商 CDN 图片与字体绕过 CORS 限制，绝不触碰宿主页面自身的 window.fetch。
 */
function installExtensionFetchProxy(): () => void {
  const originalFetch = window.fetch;
  const pageOrigin = window.location.origin;
  const cache = new Map<
    string,
    Promise<{ bytes: Uint8Array<ArrayBuffer>; mimeType: string; status: number }>
  >();

  async function fetchViaBackground(
    url: string,
  ): Promise<{ bytes: Uint8Array<ArrayBuffer>; mimeType: string; status: number }> {
    const existing = cache.get(url);
    if (existing) return existing;

    const task = (async () => {
      const response = (await browser.runtime.sendMessage({
        type: 'PROXY_FETCH_ASSET',
        url,
      })) as ProxyFetchResponse | undefined;

      if (!response?.ok) {
        throw new Error(response?.error ?? '代理资源拉取失败');
      }

      return {
        bytes: base64ToBytes(response.base64),
        mimeType: response.mimeType || 'application/octet-stream',
        status: response.status || 200,
      };
    })().catch((err) => {
      // 失败结果不缓存，避免短暂抖动阻塞同 URL 的后续重试
      cache.delete(url);
      throw err;
    });

    cache.set(url, task);
    return task;
  }

  const proxiedFetch: typeof window.fetch = async (...args) => {
    const [input, init] = args;
    const signal = init?.signal;
    if (signal?.aborted) {
      throw new DOMException('请求已取消', 'AbortError');
    }

    const rawUrl = extractFetchUrl(input);
    const method = extractFetchMethod(input, init);

    if (rawUrl && method === 'GET' && isCrossOriginHttpUrl(rawUrl, pageOrigin)) {
      const absoluteUrl = new URL(rawUrl, window.location.href).href;
      try {
        const asset = await fetchViaBackground(absoluteUrl);
        if (signal?.aborted) {
          throw new DOMException('请求已取消', 'AbortError');
        }
        const body = NULL_BODY_STATUSES.has(asset.status) ? null : asset.bytes;
        return new Response(body, {
          status: asset.status,
          headers: { 'content-type': asset.mimeType },
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        return Reflect.apply(originalFetch, window, args) as Promise<Response>;
      }
    }

    return Reflect.apply(originalFetch, window, args) as Promise<Response>;
  };

  window.fetch = proxiedFetch;

  return () => {
    window.fetch = originalFetch;
    cache.clear();
  };
}

function uploadSinglePngToBackground(payload: {
  url: string;
  title: string;
  cssWidth: number;
  cssHeight: number;
  scale: number;
  pixelWidth: number;
  pixelHeight: number;
  bytes: Uint8Array;
  warnings: string[];
}): Promise<string> {
  return new Promise((resolve, reject) => {
    const port = browser.runtime.connect({ name: 'domparcel-capture-upload' });
    let settled = false;

    const finishError = (message: string) => {
      if (settled) return;
      settled = true;
      try {
        port.disconnect();
      } catch {
        // 忽略已断开端口的重复关闭
      }
      reject(new Error(message));
    };

    port.onMessage.addListener((msg: unknown) => {
      if (settled || !msg || typeof msg !== 'object') return;
      const result = msg as { ok?: boolean; captureId?: string; error?: string };
      settled = true;
      port.disconnect();
      if (result.ok && result.captureId) {
        resolve(result.captureId);
      } else {
        reject(new Error(result.error ?? '保存长截图到本地工作台失败。'));
      }
    });

    port.onDisconnect.addListener(() => {
      if (!settled) {
        settled = true;
        reject(new Error('与后台传输长截图的连接意外中断，请重试。'));
      }
    });

    try {
      port.postMessage({
        kind: 'start',
        meta: {
          url: payload.url,
          title: payload.title,
          cssWidth: payload.cssWidth,
          cssHeight: payload.cssHeight,
          scale: payload.scale,
          pixelWidth: payload.pixelWidth,
          pixelHeight: payload.pixelHeight,
          warnings: payload.warnings,
        },
      });

      const { bytes } = payload;
      for (let offset = 0; offset < bytes.length; offset += UPLOAD_PACKET_BYTES) {
        const packet = bytes.subarray(offset, Math.min(bytes.length, offset + UPLOAD_PACKET_BYTES));
        port.postMessage({
          kind: 'packet',
          base64: bytesToBase64(packet),
        });
      }

      port.postMessage({ kind: 'end' });
    } catch (err) {
      finishError(err instanceof Error ? err.message : '发送长截图数据失败。');
    }
  });
}

function summarizeCaptureWarnings(
  warnings: ReadonlyArray<{ code: string; message: string }>,
): string[] {
  const messages = new Set<string>();
  for (const item of warnings) {
    if (item.code === 'canvas-clamp' || item.code === 'raster-clamp') {
      messages.add('页面超过浏览器单画布高度上限，已自动等比微缩以保证整图完整渲染。');
    } else if (item.code === 'iframe-cross-origin') {
      messages.add('页面包含受安全限制的跨域内嵌框架（iframe），相关区域可能无法完整显示。');
    } else if (item.code === 'image-fallback' || item.code === 'canvas-tainted') {
      messages.add('个别外站图片因防盗链或网络受限未能内联，已按降级方式渲染。');
    }
  }
  return [...messages];
}

async function runHtmlLongScreenshot(): Promise<string> {
  if (isRunningInTab) {
    throw new Error('当前页面正在生成长截图，请稍候...');
  }

  isRunningInTab = true;
  const docEl = document.documentElement;
  const cssWidth = Math.max(docEl.clientWidth || window.innerWidth || 1280, 1);
  const cssHeight = Math.max(
    docEl.scrollHeight || 0,
    document.body?.scrollHeight || 0,
    window.innerHeight || 800,
  );
  const scale = resolveCaptureScale(cssWidth, window.devicePixelRatio || 1);
  const backgroundColor = resolvePageBackgroundColor();

  reportProgress('正在读取已渲染 HTML 并内联页面图片...');
  const restoreFetch = installExtensionFetchProxy();

  try {
    const capture = await snapdom(docEl, {
      scale,
      dpr: 1,
      backgroundColor,
      embedFonts: 'auto',
      fast: true,
      compress: true,
      cache: 'disabled',
    });

    reportProgress('正在将 HTML 直接渲染为整张长截图...');
    const pngBlob = await capture.toBlob({ format: 'png' });
    const bytes = new Uint8Array(await pngBlob.arrayBuffer());
    const dims = readPngDimensions(bytes);

    const pixelWidth = dims?.width ?? Math.round(capture.meta.targetW * scale);
    const pixelHeight = dims?.height ?? Math.round(capture.meta.targetH * scale);
    const warnings = summarizeCaptureWarnings(capture.warnings);

    reportProgress('正在写入本地工作台...');
    return await uploadSinglePngToBackground({
      url: window.location.href,
      title: document.title.trim() || '未命名网页',
      cssWidth,
      cssHeight,
      scale,
      pixelWidth,
      pixelHeight,
      bytes,
      warnings,
    });
  } finally {
    restoreFetch();
    isRunningInTab = false;
  }
}

export default defineUnlistedScript(() => {
  if (window.__DOMPARCEL_HTML_CAPTURE_BOUND__) {
    return;
  }
  window.__DOMPARCEL_HTML_CAPTURE_BOUND__ = true;

  browser.runtime.onMessage.addListener(
    (
      message: unknown,
      _sender,
      sendResponse: (response: CaptureMessageResult) => void,
    ): true | undefined => {
      if (
        !message ||
        typeof message !== 'object' ||
        (message as { type?: unknown }).type !== 'RUN_HTML_CAPTURE'
      ) {
        return undefined;
      }

      void runHtmlLongScreenshot()
        .then((captureId) => sendResponse({ ok: true, captureId }))
        .catch((error) =>
          sendResponse({
            ok: false,
            error: error instanceof Error ? error.message : '基于 HTML 生成长截图失败，请重试。',
          }),
        );
      return true;
    },
  );
});
