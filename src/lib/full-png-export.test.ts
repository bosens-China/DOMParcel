import { inflateSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { normalizeRanges, renderFullPng } from './full-png-export';
import { readPngDimensions } from './html-capture-utils';
import type { LoadedCaptureTile } from './renderer';

afterEach(() => vi.unstubAllGlobals());

function inflatePngScanlines(bytes: Uint8Array): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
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
  return new Uint8Array(inflateSync(joinedCompressed));
}

function createRowTaggedCanvasMock(
  tileBases: Map<HTMLImageElement, number>,
  drawCalls?: Array<{ image: HTMLImageElement; sy: number; sh: number }>,
) {
  let activeImage: HTMLImageElement | null = null;
  let activeStartY = 0;
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      clearRect: vi.fn(),
      drawImage(image: HTMLImageElement, _sx: number, sy: number, _sw: number, sh: number) {
        activeImage = image;
        activeStartY = sy;
        drawCalls?.push({ image, sy, sh });
      },
      getImageData(_x: number, _y: number, width: number, rows: number) {
        const data = new Uint8ClampedArray(width * rows * 4);
        const base = (activeImage && tileBases.get(activeImage)) ?? 0;
        for (let row = 0; row < rows; row += 1) {
          const val = (base + activeStartY + row) & 0xff;
          data.fill(val, row * width * 4, (row + 1) * width * 4);
        }
        return { data };
      },
    }),
  };
  return canvas;
}

it('normalizes, sorts, clamps, drops empties, and merges overlapping or adjacent ranges', () => {
  expect(
    normalizeRanges(
      [
        { yStart: 100, yEnd: 150 },
        { yStart: -20, yEnd: 40 },
        { yStart: 40, yEnd: 70 },
        { yStart: 120, yEnd: 260 },
        { yStart: 90, yEnd: 90 },
        { yStart: 80, yEnd: 60 },
        { yStart: Number.NaN, yEnd: 10 },
      ],
      200,
    ),
  ).toEqual([
    { yStart: 0, yEnd: 70 },
    { yStart: 100, yEnd: 200 },
  ]);

  expect(normalizeRanges([{ yStart: 200, yEnd: 300 }], 200)).toEqual([]);
  expect(normalizeRanges([], 200)).toEqual([]);
});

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
  expect(blob.type).toBe('image/png');
  expect(readPngDimensions(bytes)).toEqual({ width: 2, height: 2 * height });

  const scanlines = inflatePngScanlines(bytes);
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
  const canvas = createRowTaggedCanvasMock(
    new Map([
      [firstImage, 10],
      [secondImage, 200],
    ]),
    drawCalls,
  );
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
  expect(readPngDimensions(bytes)).toEqual({ width: 2, height: 50 });
  expect(drawCalls).toEqual([
    { image: firstImage, sy: 80, sh: 20 },
    { image: secondImage, sy: 0, sh: 30 },
  ]);

  const scanlines = inflatePngScanlines(bytes);
  const rowLength = 9;
  expect(scanlines).toHaveLength(50 * rowLength);
  expect(scanlines.subarray(0, rowLength)).toEqual(
    new Uint8Array([0, ...Array<number>(8).fill(90)]),
  );
  expect(scanlines.subarray(20 * rowLength, 21 * rowLength)).toEqual(
    new Uint8Array([0, ...Array<number>(8).fill(200)]),
  );
  expect(canvas.width).toBe(0);
  expect(canvas.height).toBe(0);
});

it('stitches out deleted middle blocks gaplessly across tiles and trims edge crops', async () => {
  const tile0 = {} as HTMLImageElement;
  const tile1 = {} as HTMLImageElement;
  const drawCalls: Array<{ image: HTMLImageElement; sy: number; sh: number }> = [];
  const canvas = createRowTaggedCanvasMock(
    new Map([
      [tile0, 0],
      [tile1, 100],
    ]),
    drawCalls,
  );
  vi.stubGlobal('document', { createElement: () => canvas });

  const tiles: LoadedCaptureTile[] = [tile0, tile1].map((image, index) => ({
    index,
    image,
    width: 2,
    height: 100,
    yOffset: index * 100,
    blob: new Blob([], { type: 'image/png' }),
    url: '',
  }));

  // 裁剪首尾 [10, 190] 并跳过中间 [40, 120]；相邻片段 [120, 150] 与 [150, 190] 应自动合并
  const blob = await renderFullPng(tiles, {
    ranges: [
      { yStart: 10, yEnd: 40 },
      { yStart: 120, yEnd: 150 },
      { yStart: 150, yEnd: 190 },
    ],
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  expect(readPngDimensions(bytes)).toEqual({ width: 2, height: 100 });
  expect(drawCalls).toEqual([
    { image: tile0, sy: 10, sh: 30 },
    { image: tile1, sy: 20, sh: 64 },
    { image: tile1, sy: 84, sh: 6 },
  ]);

  const scanlines = inflatePngScanlines(bytes);
  const rowLength = 9;
  expect(scanlines).toHaveLength(100 * rowLength);
  // 首行来自 y=10
  expect(scanlines.subarray(0, rowLength)).toEqual(
    new Uint8Array([0, ...Array<number>(8).fill(10)]),
  );
  // 第 29 行来自 y=39
  expect(scanlines.subarray(29 * rowLength, 30 * rowLength)).toEqual(
    new Uint8Array([0, ...Array<number>(8).fill(39)]),
  );
  // 第 30 行紧接 y=120（中间 40..120 已被无缝剔除）
  expect(scanlines.subarray(30 * rowLength, 31 * rowLength)).toEqual(
    new Uint8Array([0, ...Array<number>(8).fill(120)]),
  );
  // 末行来自 y=189
  expect(scanlines.subarray(99 * rowLength, 100 * rowLength)).toEqual(
    new Uint8Array([0, ...Array<number>(8).fill(189)]),
  );
});

it('guards single-tile PNG fast path strictly and rejects empty ranges', async () => {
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

  // 全覆盖单区间或合并后全覆盖单区间命中快路径
  expect(await renderFullPng([tile], { yStart: -10, yEnd: 999 })).toBe(originalBlob);
  expect(
    await renderFullPng([tile], {
      ranges: [
        { yStart: 0, yEnd: 20 },
        { yStart: 20, yEnd: 40 },
      ],
    }),
  ).toBe(originalBlob);
  expect(createElement).not.toHaveBeenCalled();

  // 中间删除一块（合并为 2 段）必须走重编码
  const stitched = await renderFullPng([tile], {
    ranges: [
      { yStart: 0, yEnd: 15 },
      { yStart: 25, yEnd: 40 },
    ],
  });
  expect(stitched).not.toBe(originalBlob);
  expect(readPngDimensions(new Uint8Array(await stitched.arrayBuffer()))).toEqual({
    width: 4,
    height: 30,
  });

  // 非 PNG 单 tile 即使全范围也不能走快路径
  const webpTile: LoadedCaptureTile = {
    ...tile,
    blob: new Blob([Uint8Array.of(1, 2, 3)], { type: 'image/webp' }),
  };
  const converted = await renderFullPng([webpTile], { ranges: [{ yStart: 0, yEnd: 40 }] });
  expect(converted).not.toBe(webpTile.blob);
  expect(converted.type).toBe('image/png');

  // 单边裁剪走重编码
  const croppedResult = await renderFullPng([tile], { yStart: 10, yEnd: 25 });
  expect(croppedResult).not.toBe(originalBlob);
  expect(readPngDimensions(new Uint8Array(await croppedResult.arrayBuffer()))).toEqual({
    width: 4,
    height: 15,
  });
  expect(createElement).toHaveBeenCalledTimes(3);

  // 空区间明确报错
  await expect(renderFullPng([tile], { ranges: [] })).rejects.toThrow('没有可导出的长图区域');
});
