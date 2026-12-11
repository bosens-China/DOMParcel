import { inflateSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { renderFullPng } from './full-png-export';
import { readPngDimensions } from './html-capture-utils';
import type { LoadedCaptureTile } from './renderer';

afterEach(() => vi.unstubAllGlobals());

it('exports scanlines from every tile at their original dimensions', async () => {
  const firstImage = {} as HTMLImageElement;
  const secondImage = {} as HTMLImageElement;
  let color = 0;
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      clearRect: vi.fn(),
      drawImage(image: HTMLImageElement) {
        color = image === firstImage ? 21 : 147;
      },
      getImageData(_x: number, _y: number, width: number, rows: number) {
        return { data: new Uint8ClampedArray(width * rows * 4).fill(color) };
      },
    }),
  };
  vi.stubGlobal('document', { createElement: () => canvas });

  const height = 9000;
  const tiles: LoadedCaptureTile[] = [firstImage, secondImage].map((image, index) => ({
    index,
    image,
    width: 2,
    height,
    yOffset: index * height,
    blob: new Blob([], { type: 'image/webp' }),
    url: '',
  }));
  const blob = await renderFullPng(tiles);
  const bytes = Buffer.from(await blob.arrayBuffer());
  expect(blob.type).toBe('image/png');
  expect(readPngDimensions(bytes)).toEqual({ width: 2, height: 2 * height });

  const compressed: Buffer[] = [];
  for (let offset = 8; offset < bytes.length;) {
    const size = bytes.readUInt32BE(offset);
    const dataStart = offset + 8;
    if (bytes.toString('ascii', offset + 4, dataStart) === 'IDAT') {
      compressed.push(bytes.subarray(dataStart, dataStart + size));
    }
    offset = dataStart + size + 4;
  }
  const scanlines = inflateSync(Buffer.concat(compressed));
  const rowLength = 9; // 滤波字节与两个 RGBA 像素
  expect(scanlines).toHaveLength(2 * height * rowLength);
  expect(scanlines.subarray(0, rowLength)).toEqual(Buffer.of(0, ...Array<number>(8).fill(21)));
  expect(scanlines.subarray(height * rowLength, (height + 1) * rowLength)).toEqual(
    Buffer.of(0, ...Array<number>(8).fill(147)),
  );
  expect(canvas.width).toBe(0);
  expect(canvas.height).toBe(0);
});
