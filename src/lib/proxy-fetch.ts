import { bytesToBase64, isSafeHttpUrl } from '@/lib/html-capture-utils';
import type { ProxyFetchResponse } from '@/lib/types';

const PROXY_TIMEOUT_MS = 15_000;
const MAX_PROXY_ASSET_BYTES = 20 * 1024 * 1024;

export async function handleProxyFetch(url: string): Promise<ProxyFetchResponse> {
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
