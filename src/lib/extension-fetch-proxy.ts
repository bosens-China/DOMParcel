import { base64ToBytes, isCrossOriginHttpUrl } from './html-capture-utils';
import type { ProxyFetchResponse } from './types';

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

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
export function installExtensionFetchProxy(): () => void {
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
