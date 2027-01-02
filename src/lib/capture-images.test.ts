import { afterEach, expect, it, vi } from 'vitest';
import type { CaptureContext } from '@zumer/snapdom';
import { createCaptureImageOptions } from './capture-images';

afterEach(() => vi.unstubAllGlobals());

class TestImage {
  src = 'https://example.org/fallback.jpg';
  srcset = '/small.jpg 300w, /photo?size=640,480 640w';
  currentSrc = '';
  naturalWidth = 0;
  complete = false;
  closest = () => null;
  getAttribute = (name: string) => (name === 'src' ? this.src : null);
}

function setup(candidate: string, loaded = false, srcset?: string) {
  vi.stubGlobal('HTMLImageElement', TestImage);
  const source = new TestImage();
  if (srcset !== undefined) source.srcset = srcset;
  if (loaded) Object.assign(source, { currentSrc: candidate, complete: true, naturalWidth: 640 });
  const element = Object.assign(new TestImage(), { src: candidate }) as unknown as HTMLImageElement;
  const options = createCaptureImageOptions();
  options.plugins[0]!.afterClone!({
    clone: { querySelectorAll: () => [element] },
    nodeMap: new WeakMap([[element, source]]),
  } as unknown as CaptureContext);
  return { source, element, fallback: () => options.fallbackURL({ element, src: candidate }) };
}

it.each(['480', '/photo?size=640'])(
  'replaces a split lazy image URL (%s) on the clone only',
  (candidate) => {
    const { source, element } = setup(candidate);
    expect(element.src).toBe('https://example.org/fallback.jpg');
    expect(source.srcset).toContain('/photo?size=640,480');
    expect(source.currentSrc).toBe('');
  },
);

it.each(['/small.jpg', '/photo?size=640,480', '/override.png'])(
  'leaves intact image URLs alone (%s)',
  (candidate) => {
    expect(setup(candidate).element.src).toBe(candidate);
  },
);

it.each(['/a.jpg 1x,/b.jpg 2x', '/a.jpg 320w,/b.jpg 640w'])(
  'preserves a valid candidate after a compact descriptor in %s',
  (srcset) => {
    expect(setup('/b.jpg', false, srcset).element.src).toBe('/b.jpg');
  },
);

it('never substitutes an unloaded image or a different responsive candidate', async () => {
  const decode = vi.fn();
  vi.stubGlobal('createImageBitmap', decode);
  expect(await setup('/small.jpg').fallback()).toBe('');
  const { source, fallback } = setup('https://example.org/small.jpg', true);
  source.currentSrc = 'https://example.org/large.jpg';
  expect(await fallback()).toBe('');
  expect(decode).not.toHaveBeenCalled();
});

it.each([false, true])(
  'reuses decoded pixels only if readable and releases resources (blocked=%s)',
  async (blocked) => {
    const close = vi.fn();
    const drawImage = vi.fn();
    vi.stubGlobal('createImageBitmap', async () => ({ width: 640, height: 480, close }));
    const canvas = {
      width: 640,
      height: 480,
      getContext: () => ({ drawImage }),
      convertToBlob: async () => {
        if (blocked) throw new DOMException('Tainted canvas', 'SecurityError');
        return new Blob(['abc'], { type: 'image/png' });
      },
    };
    vi.stubGlobal('OffscreenCanvas', function () {
      return canvas;
    });
    const { fallback } = setup('https://example.org/photo?size=640,480', true);
    expect(await fallback()).toBe(blocked ? '' : 'data:image/png;base64,YWJj');
    expect(drawImage).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  },
);
