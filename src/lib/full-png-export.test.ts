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

it('crops across multiple tiles while preserving exact row boundaries', async () => {
  const firstImage = {} as HTMLImageElement;
  const secondImage = {} as HTMLImageElement;
  const drawCalls: Array<{ image: HTMLImageElement; sy: number; sh: number }> = [];
  let activeImage: HTMLImageElement = firstImage;
  let activeStartY = 0;

  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      clearRect: vi.fn(),
      drawImage(image: HTMLImageElement, _sx: number, sy: number, _sw: number, sh: number) {
        activeImage = image;
        activeStartY = sy;
        drawCalls.push({ image, sy, sh });
      },
      getImageData(_x: number, _y: number, width: number, rows: number) {
        const data = new Uint8ClampedArray(width * rows * 4);
        const base = activeImage === firstImage ? 10 : 200;
        for (let row = 0; row < rows; row += 1) {
          const val = (base + activeStartY + row) & 0xff;
          data.fill(val, row * width * 4, (row + 1) * width * 4);
        }
        return { data };
      },
    }),
  };
  vi.stubGlobal('document', { createElement: () => canvas });

  const tiles: LoadedCaptureTile[] = [firstImage, secondImage].map((image, index) => ({
    index,
    image,
    width: 2,
    height: 100,
    yOffset: index * 100,
    blob: new Blob([], { type: 'image/png' }),
    url: '',
  }));

  const blob = await renderFullPng(tiles, { yStart: 80, yEnd: 130 });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(readPngDimensions(bytes)).toEqual({ width: 2, height: 50 });
  expect(drawCalls).toEqual([
    { image: firstImage, sy: 80, sh: 20 },
    { image: secondImage, sy: 0, sh: 30 },
  ]);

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
  const rowLength = 9;
  expect(scanlines).toHaveLength(50 * rowLength);
  // 第一行对应 tile 0 第 80 行（10 + 80 = 90）
  expect(scanlines.subarray(0, rowLength)).toEqual(
    new Uint8Array([0, ...Array<number>(8).fill(90)]),
  );
  // 第 20 行（0-based）对应 tile 1 第 0 行（200 + 0 = 200）
  expect(scanlines.subarray(20 * rowLength, 21 * rowLength)).toEqual(
    new Uint8Array([0, ...Array<number>(8).fill(200)]),
  );
  expect(canvas.width).toBe(0);
  expect(canvas.height).toBe(0);
});

it('keeps single-tile PNG fast path only when uncropped and clamps invalid crop bounds', async () => {
  const createElement = vi.fn(() => ({
    width: 0,
    height: 0,
    getContext: () => ({
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: (_x: number, _y: number, width: number, rows: number) => ({
        data: new Uint8ClampedArray(width * rows * 4).fill(77),
      }),
    }),
  }));
  vi.stubGlobal('document', { createElement });

  const originalBlob = new Blob([Uint8Array.of(1, 2, 3)], { type: 'image/png' });
  const tile: LoadedCaptureTile = {
    index: 0,
    image: {} as HTMLImageElement,
    width: 4,
    height: 40,
    yOffset: 0,
    blob: originalBlob,
    url: '',
  };

  const fullResult = await renderFullPng([tile], { yStart: -10, yEnd: 999 });
  expect(fullResult).toBe(originalBlob);
  expect(createElement).not.toHaveBeenCalled();

  const croppedResult = await renderFullPng([tile], { yStart: 10, yEnd: 25 });
  expect(croppedResult).not.toBe(originalBlob);
  expect(readPngDimensions(new Uint8Array(await croppedResult.arrayBuffer()))).toEqual({
    width: 4,
    height: 15,
  });
  expect(createElement).toHaveBeenCalledTimes(1);
});
