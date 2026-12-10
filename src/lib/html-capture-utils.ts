export const MAX_CAPTURE_PHYSICAL_WIDTH = 3200;

const RESTRICTED_PROTOCOLS = [
  'chrome:',
  'chrome-extension:',
  'edge:',
  'about:',
  'devtools:',
  'view-source:',
];

export function assertCapturableUrl(url: string | undefined): void {
  if (!url) {
    throw new Error('当前标签页没有可截取的网页地址。');
  }
  const lower = url.toLowerCase();
  if (RESTRICTED_PROTOCOLS.some((protocol) => lower.startsWith(protocol))) {
    throw new Error('浏览器内置页面不支持截图，请切换到普通网页后再试。');
  }
  if (
    lower.startsWith('https://chrome.google.com/webstore') ||
    lower.startsWith('https://chromewebstore.google.com')
  ) {
    throw new Error('Chrome 应用商店页面受浏览器安全策略保护，无法截取。');
  }
}

export function resolveCaptureScale(cssWidth: number, devicePixelRatio: number): number {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  // Prefer integer scale (2 on Retina when width stays compact, otherwise 1) for sharp text.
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
 * Reads exact pixel width & height directly from the PNG IHDR header (bytes 16..23)
 * without having to decode the full image bitmap.
 */
export function readPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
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

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
