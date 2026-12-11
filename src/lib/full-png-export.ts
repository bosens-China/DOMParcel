import type { LoadedCaptureTile } from './renderer';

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

function* readScanlines(tiles: readonly LoadedCaptureTile[], width: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = ROWS_PER_BATCH;

  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('无法创建长图导出画布。');

    const rowBytes = width * 4;
    for (const tile of tiles) {
      for (let top = 0; top < tile.height; top += ROWS_PER_BATCH) {
        const rows = Math.min(ROWS_PER_BATCH, tile.height - top);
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
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function renderFullPng(tiles: readonly LoadedCaptureTile[]): Promise<Blob> {
  const first = tiles[0];
  if (!first) throw new Error('没有可导出的长图。');
  if (tiles.length === 1 && first.blob.type === 'image/png') return first.blob;

  const width = first.width;
  const height = tiles.reduce((sum, tile) => sum + tile.height, 0);
  const header = new Uint8Array(13);
  const dimensions = new DataView(header.buffer);
  dimensions.setUint32(0, width);
  dimensions.setUint32(4, height);
  header[8] = 8; // 位深
  header[9] = 6; // RGBA

  const scanlines = readScanlines(tiles, width);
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
