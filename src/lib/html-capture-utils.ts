export const MAX_CAPTURE_PHYSICAL_WIDTH = 3200;

const RESTRICTED_PROTOCOLS = [
  'chrome:',
  'chrome-extension:',
  'chrome-search:',
  'chrome-untrusted:',
  'edge:',
  'edge-extension:',
  'about:',
  'devtools:',
  'view-source:',
  'file:',
  'blob:',
  'data:',
];

export function assertCapturableUrl(url: string | undefined): void {
  if (!url) {
    throw new Error('当前标签页没有可截取的网页地址。');
  }
  const lower = url.toLowerCase();
  if (lower.startsWith('file:')) {
    throw new Error('本地文件页面（file://）受浏览器安全策略限制，请在普通网页中使用。');
  }
  if (RESTRICTED_PROTOCOLS.some((protocol) => lower.startsWith(protocol))) {
    throw new Error('浏览器内置或特殊协议页面不支持生成长图，请切换到普通网页后再试。');
  }
  if (
    lower.startsWith('https://chrome.google.com/webstore') ||
    lower.startsWith('https://chromewebstore.google.com')
  ) {
    throw new Error('Chrome 应用商店页面受浏览器安全策略保护，无法截取。');
  }
}

export function isSafeHttpUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function resolveCaptureScale(cssWidth: number, devicePixelRatio: number): number {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  // 优先取整数倍缩放，避免 1px 边框和中文字体发虚
  const preferred = safeDpr >= 1.75 ? 2 : 1;
  if (cssWidth * preferred > MAX_CAPTURE_PHYSICAL_WIDTH) {
    return 1;
  }
  return preferred;
}

export function isCrossOriginHttpUrl(rawUrl: string, pageOrigin: string): boolean {
  try {
    const parsed = new URL(rawUrl, pageOrigin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return parsed.origin !== pageOrigin;
  } catch {
    return false;
  }
}

/**
 * 直接读取 PNG IHDR 头部的 24 字节获取像素宽高，避免二次解码整张大图。
 */
export function readPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  if (
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a
  ) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width <= 0 || height <= 0) return null;
  return { width, height };
}

type Uint8ArrayWithNativeBase64 = Uint8Array & {
  toBase64?: () => string;
};

type Uint8ArrayConstructorWithNativeBase64 = Uint8ArrayConstructor & {
  fromBase64?: (base64: string) => Uint8Array<ArrayBuffer>;
};

export function bytesToBase64Fallback(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytesFallback(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const nativeToBase64 = (bytes as Uint8ArrayWithNativeBase64).toBase64;
  if (typeof nativeToBase64 === 'function') {
    return nativeToBase64.call(bytes);
  }
  return bytesToBase64Fallback(bytes);
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const nativeFromBase64 = (Uint8Array as Uint8ArrayConstructorWithNativeBase64).fromBase64;
  if (typeof nativeFromBase64 === 'function') {
    return nativeFromBase64.call(Uint8Array, base64);
  }
  return base64ToBytesFallback(base64);
}
