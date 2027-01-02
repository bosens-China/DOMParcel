import { afterEach, expect, it, vi } from 'vitest';
import type { LoadedCaptureTile } from './renderer';

const script = vi.hoisted(() => ({ url: '' }));
vi.mock('./slice-encode.worker.ts?worker&url', () => ({
  get default() {
    return script.url;
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each(['http://127.0.0.1:3000/worker.js', 'chrome-extension://other/worker.js'])(
  'renders slices and combined ranges without constructing a cross-origin worker at %s',
  async (url) => {
    script.url = url;
    vi.stubGlobal('location', new URL('chrome-extension://abc/workbench.html'));
    const worker = vi.fn();
    vi.stubGlobal('Worker', worker);
    vi.stubGlobal('OffscreenCanvas', class {});
    vi.stubGlobal('createImageBitmap', vi.fn());
    const drawImage = vi.fn();
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({ drawImage, fillRect: vi.fn() }),
        toBlob: (done: BlobCallback, type: string) => done(new Blob(['encoded'], { type })),
      }),
    });

    const { renderRegion, renderRegionsParallel, renderRanges } = await import('./renderer');
    const tiles: LoadedCaptureTile[] = [
      {
        index: 0,
        yOffset: 0,
        width: 8,
        height: 16,
        image: {} as HTMLImageElement,
        blob: new Blob(),
        url: '',
      },
    ];
    const range = { yStart: 0, yEnd: 8 };
    const slice = await renderRegion(tiles, 8, 16, 0, 8, null, 'png');
    const pages = await renderRegionsParallel(tiles, 8, 16, [
      { ...range, maxEdge: null, format: 'jpeg' },
      { yStart: 8, yEnd: 16, maxEdge: null, format: 'png' },
    ]);
    const combined = await renderRanges(
      tiles,
      8,
      16,
      [range, { yStart: 12, yEnd: 16 }],
      null,
      'jpeg',
    );
    expect(worker).not.toHaveBeenCalled();
    expect(createImageBitmap).not.toHaveBeenCalled();
    expect(drawImage).toHaveBeenCalledTimes(5);
    expect(slice.blob.type).toBe('image/png');
    expect(pages.map((page) => page.blob.type)).toEqual(['image/jpeg', 'image/png']);
    expect(combined.height).toBe(12);
  },
);
