import { describe, expect, it } from 'vitest';
import {
  assertCapturableUrl,
  base64ToBytes,
  base64ToBytesFallback,
  bytesToBase64,
  bytesToBase64Fallback,
  isCrossOriginHttpUrl,
  isSafeHttpUrl,
  readPngDimensions,
  resolveCaptureScale,
} from './html-capture-utils';

// Minimal valid 1x1 PNG (width=1, height=1)
const ONE_BY_ONE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('html-capture-utils', () => {
  it('validates capturable web URLs and rejects restricted browser pages', () => {
    expect(() => assertCapturableUrl('https://detail.tmall.com/item.htm?id=123')).not.toThrow();
    expect(() => assertCapturableUrl('http://localhost:3000')).not.toThrow();
    expect(() => assertCapturableUrl(undefined)).toThrow();
    expect(() => assertCapturableUrl('chrome://extensions')).toThrow();
    expect(() => assertCapturableUrl('chrome-extension://abcdef/workbench.html')).toThrow();
    expect(() => assertCapturableUrl('file:///Users/demo/test.html')).toThrow();
    expect(() => assertCapturableUrl('https://chromewebstore.google.com/detail/foo')).toThrow();
    expect(isSafeHttpUrl('https://example.com')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
  });

  it('picks crisp integer scale and clamps ultra-wide viewports', () => {
    expect(resolveCaptureScale(1440, 1)).toBe(1);
    expect(resolveCaptureScale(1440, 2)).toBe(2);
    expect(resolveCaptureScale(2000, 2)).toBe(1);
  });

  it('identifies cross-origin HTTP(S) assets while ignoring same-origin and data/blob URLs', () => {
    const origin = 'https://item.jd.com';
    expect(isCrossOriginHttpUrl('https://img10.360buyimg.com/n1/foo.jpg', origin)).toBe(true);
    expect(isCrossOriginHttpUrl('https://item.jd.com/assets/logo.png', origin)).toBe(false);
    expect(isCrossOriginHttpUrl('/relative/image.png', origin)).toBe(false);
    expect(isCrossOriginHttpUrl('data:image/png;base64,AAAA', origin)).toBe(false);
    expect(isCrossOriginHttpUrl('blob:https://item.jd.com/123', origin)).toBe(false);
  });

  it('parses exact width and height from PNG IHDR header', () => {
    const bytes = base64ToBytes(ONE_BY_ONE_PNG_BASE64);
    expect(readPngDimensions(bytes)).toEqual({ width: 1, height: 1 });
    expect(readPngDimensions(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });

  it('round-trips binary bytes through both native and fallback base64 paths without corruption', () => {
    const original = new Uint8Array(70_000);
    for (let i = 0; i < original.length; i += 1) {
      original[i] = (i * 31 + 17) & 0xff;
    }

    const encoded = bytesToBase64(original);
    const fallbackEncoded = bytesToBase64Fallback(original);
    expect(encoded).toBe(fallbackEncoded);
    expect(base64ToBytes(encoded)).toEqual(original);
    expect(base64ToBytesFallback(fallbackEncoded)).toEqual(original);
  });
});
