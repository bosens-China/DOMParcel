import type { LoadedCaptureTile } from './renderer';
import { normalizeVerticalRanges, type VerticalRange } from './tile-layout';

const PNG_SIGNATURE = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const ROWS_PER_BATCH = 64;
const chunkTypeEncoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return crc;
});

function pngChunk(type: 'IHDR' | 'IDAT' | 'IEND', data: Uint8Array = new Uint8Array(0)) {
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(chunkTypeEncoder.encode(type), 4);
  chunk.set(data, 8);

  let crc = 0xffffffff;
  for (let offset = 4; offset < chunk.length - 4; offset += 1) {
    crc = (crc >>> 8) ^ crcTable[(crc ^ chunk[offset]!) & 0xff]!;
  }
  view.setUint32(chunk.length - 4, crc ^ 0xffffffff);
  return chunk;
}

export type FullPngCropRange = VerticalRange;

export interface FullPngRenderOptions {
  ranges?: readonly FullPngCropRange[];
}

export function normalizeRanges(
  ranges: readonly FullPngCropRange[],
  totalHeight: number,
): FullPngCropRange[] {
  return normalizeVerticalRanges(ranges, totalHeight);
}

function resolveRenderRanges(
  options: FullPngCropRange | FullPngRenderOptions | undefined,
  totalHeight: number,
): FullPngCropRange[] {
  if (!options) {
    return [{ yStart: 0, yEnd: totalHeight }];
  }

  if ('yStart' in options && 'yEnd' in options) {
    const rawStart = Number.isFinite(options.yStart) ? Math.round(options.yStart) : 0;
    const rawEnd = Number.isFinite(options.yEnd) ? Math.round(options.yEnd) : totalHeight;
    const yStart = Math.max(0, Math.min(totalHeight - 1, rawStart));
    const yEnd = Math.max(yStart + 1, Math.min(totalHeight, rawEnd));
    return [{ yStart, yEnd }];
  }

  if (!options.ranges) {
    return [{ yStart: 0, yEnd: totalHeight }];
  }
  return normalizeRanges(options.ranges, totalHeight);
}

function* readScanlines(
  tiles: readonly LoadedCaptureTile[],
  width: number,
  ranges: readonly FullPngCropRange[],
) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = ROWS_PER_BATCH;

  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('无法创建长图导出画布。');

    const rowBytes = width * 4;
    for (const range of ranges) {
      let tileTop = 0;
      for (const tile of tiles) {
        const tileBottom = tileTop + tile.height;
        const srcStart = Math.max(0, range.yStart - tileTop);
        const srcEnd = Math.min(tile.height, range.yEnd - tileTop);
        tileTop = tileBottom;
        if (srcEnd <= srcStart) continue;

        for (let top = srcStart; top < srcEnd; top += ROWS_PER_BATCH) {
          const rows = Math.min(ROWS_PER_BATCH, srcEnd - top);
          ctx.clearRect(0, 0, width, rows);
          ctx.drawImage(tile.image, 0, top, tile.width, rows, 0, 0, width, rows);
          const pixels = ctx.getImageData(0, 0, width, rows).data;
          const scanlines = new Uint8Array(rows * (rowBytes + 1));

          for (let row = 0; row < rows; row += 1) {
            // 每行以 PNG 滤波类型 0 开头，随后是未滤波的 RGBA 像素。
            const start = row * rowBytes;
            scanlines.set(pixels.subarray(start, start + rowBytes), row * (rowBytes + 1) + 1);
          }
          yield scanlines;
        }
      }
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function renderFullPng(
  tiles: readonly LoadedCaptureTile[],
  options?: FullPngCropRange | FullPngRenderOptions,
): Promise<Blob> {
  const first = tiles[0];
  if (!first) throw new Error('没有可导出的长图。');

  const width = first.width;
  const totalHeight = tiles.reduce((sum, tile) => sum + tile.height, 0);
  if (width <= 0 || totalHeight <= 0) throw new Error('没有可导出的长图。');

  const merged = resolveRenderRanges(options, totalHeight);
  if (merged.length === 0) throw new Error('没有可导出的长图区域。');

  const isFullRange =
    merged.length === 1 && merged[0]!.yStart === 0 && merged[0]!.yEnd === totalHeight;

  if (isFullRange && tiles.length === 1 && first.blob.type === 'image/png') return first.blob;

  const height = merged.reduce((sum, range) => sum + (range.yEnd - range.yStart), 0);
  const header = new Uint8Array(13);
  const dimensions = new DataView(header.buffer);
  dimensions.setUint32(0, width);
  dimensions.setUint32(4, height);
  header[8] = 8; // 位深
  header[9] = 6; // RGBA

  const scanlines = readScanlines(tiles, width, merged);
  const reader = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      const next = scanlines.next();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    cancel() {
      scanlines.return(undefined);
    },
  })
    .pipeThrough(new CompressionStream('deflate'))
    .getReader();

  const chunks = [PNG_SIGNATURE, pngChunk('IHDR', header)];
  try {
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      chunks.push(pngChunk('IDAT', next.value));
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  chunks.push(pngChunk('IEND'));
  return new Blob(chunks, { type: 'image/png' });
}
