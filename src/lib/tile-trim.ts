import type { EncodedCaptureTile } from './capture-upload-client';

const STRIP_SCAN_ROWS = 256;
const COLOR_TOLERANCE = 3;
const TRIM_MIN_SAVINGS_PX = 160;
const BOTTOM_PADDING_CSS_PX = 48;

export type RgbaTuple = readonly [number, number, number, number];

/**
 * 在 RGBA 像素缓冲中自底向上扫描，返回最后一行与参考背景色存在差异的行号；全同色时返回 -1。
 */
export function findLastContentRowInRgba(
  data: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  refColor: RgbaTuple,
  tolerance = COLOR_TOLERANCE,
): number {
  const [r0, g0, b0, a0] = refColor;
  const rowStride = width * 4;

  for (let y = height - 1; y >= 0; y -= 1) {
    const rowStart = y * rowStride;
    for (let offset = rowStart; offset < rowStart + rowStride; offset += 4) {
      if (
        Math.abs(data[offset]! - r0) > tolerance ||
        Math.abs(data[offset + 1]! - g0) > tolerance ||
        Math.abs(data[offset + 2]! - b0) > tolerance ||
        Math.abs(data[offset + 3]! - a0) > tolerance
      ) {
        return y;
      }
    }
  }

  return -1;
}

export function computeSuggestedCropBottom(
  tileHeights: readonly number[],
  lastContentTileIndex: number,
  lastContentRowInTile: number,
  minKeepHeight: number,
  bottomPaddingPx: number,
): number | undefined {
  const totalHeight = tileHeights.reduce((sum, height) => sum + height, 0);
  let contentBottomY = 0;
  if (lastContentTileIndex >= 0) {
    for (let i = 0; i < lastContentTileIndex; i += 1) {
      contentBottomY += tileHeights[i]!;
    }
    contentBottomY += Math.max(0, lastContentRowInTile + 1);
  }

  const cropBottom = Math.max(
    1,
    Math.round(minKeepHeight),
    contentBottomY + Math.max(0, Math.round(bottomPaddingPx)),
  );
  return totalHeight - cropBottom >= TRIM_MIN_SAVINGS_PX ? cropBottom : undefined;
}

function scanBitmapBottomUp(
  ctx: CanvasRenderingContext2D,
  bitmap: ImageBitmap,
  refColor: RgbaTuple | null,
): { lastContentRow: number; refColor: RgbaTuple } {
  const width = bitmap.width;
  const height = bitmap.height;
  let activeRef = refColor;

  for (let stripEnd = height; stripEnd > 0; stripEnd -= STRIP_SCAN_ROWS) {
    const stripStart = Math.max(0, stripEnd - STRIP_SCAN_ROWS);
    const stripHeight = stripEnd - stripStart;

    ctx.canvas.width = width;
    ctx.canvas.height = stripHeight;
    ctx.clearRect(0, 0, width, stripHeight);
    ctx.drawImage(bitmap, 0, stripStart, width, stripHeight, 0, 0, width, stripHeight);

    const imgData = ctx.getImageData(0, 0, width, stripHeight).data;
    if (!activeRef) {
      const lastPixel = (stripHeight * width - 1) * 4;
      activeRef = [
        imgData[lastPixel]!,
        imgData[lastPixel + 1]!,
        imgData[lastPixel + 2]!,
        imgData[lastPixel + 3]!,
      ];
    }

    const localRow = findLastContentRowInRgba(imgData, width, stripHeight, activeRef);
    if (localRow >= 0) {
      return { lastContentRow: stripStart + localRow, refColor: activeRef };
    }
  }

  return {
    lastContentRow: -1,
    refColor: activeRef ?? [255, 255, 255, 255],
  };
}

/** 自底向上探测留白，供用户在工作台确认裁剪。 */
export async function suggestTrailingCropBottom(
  tiles: readonly EncodedCaptureTile[],
  minKeepPixelHeight: number,
  scale: number,
): Promise<number | undefined> {
  if (tiles.length === 0 || typeof createImageBitmap !== 'function') return undefined;

  const workCanvas = document.createElement('canvas');
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return undefined;

  try {
    let refColor: RgbaTuple | null = null;
    let foundTileIndex = -1;
    let foundRowInTile = -1;

    for (let i = tiles.length - 1; i >= 0; i -= 1) {
      const tile = tiles[i]!;
      const blob = new Blob([tile.bytes], { type: tile.mimeType });
      const bitmap = await createImageBitmap(blob);
      try {
        const scanned = scanBitmapBottomUp(ctx, bitmap, refColor);
        refColor = scanned.refColor;
        if (scanned.lastContentRow >= 0) {
          foundTileIndex = i;
          foundRowInTile = scanned.lastContentRow;
          break;
        }
      } finally {
        bitmap.close();
      }
    }

    return computeSuggestedCropBottom(
      tiles.map((t) => t.height),
      foundTileIndex,
      foundRowInTile,
      minKeepPixelHeight,
      Math.round(BOTTOM_PADDING_CSS_PX * Math.max(1, scale)),
    );
  } catch {
    return undefined;
  } finally {
    workCanvas.width = 0;
    workCanvas.height = 0;
  }
}
