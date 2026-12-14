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
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(blob.type).toBe('image/png');
  expect(readPngDimensions(bytes)).toEqual({ width: 2, height: 2 * height });

  const compressed: Uint8Array[] = [];
  for (let offset = 8; offset < bytes.length;) {
    const size = view.getUint32(offset, false);
    const dataStart = offset + 8;
    const chunkType = String.fromCharCode(
      bytes[offset + 4]!,
      bytes[offset + 5]!,
      bytes[offset + 6]!,
      bytes[offset + 7]!,
    );
    if (chunkType === 'IDAT') {
      compressed.push(bytes.subarray(dataStart, dataStart + size));
    }
    offset = dataStart + size + 4;
  }
  const totalCompressed = compressed.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const joinedCompressed = new Uint8Array(totalCompressed);
  let writeOffset = 0;
  for (const chunk of compressed) {
    joinedCompressed.set(chunk, writeOffset);
    writeOffset += chunk.byteLength;
  }
  const scanlines = new Uint8Array(inflateSync(joinedCompressed));
  const rowLength = 9; // 滤波字节与两个 RGBA 像素
  expect(scanlines).toHaveLength(2 * height * rowLength);
  expect(scanlines.subarray(0, rowLength)).toEqual(
    new Uint8Array([0, ...Array<number>(8).fill(21)]),
  );
  expect(scanlines.subarray(height * rowLength, (height + 1) * rowLength)).toEqual(
    new Uint8Array([0, ...Array<number>(8).fill(147)]),
  );
  expect(canvas.width).toBe(0);
  expect(canvas.height).toBe(0);
});
