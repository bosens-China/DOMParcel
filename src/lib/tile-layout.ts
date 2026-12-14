import { computeOutputDimensions } from './slicing';
import type { CaptureTile } from './types';

/**
 * 浏览器 Canvas 单边安全上限，防止超长单页导出时出现静默黑图。
 */
export const MAX_CANVAS_DIMENSION = 16000;

/**
 * 单块捕获条带的最大物理像素高度（远低于 WebP 16383px 与单画布高度上限）。
 */
export const CAPTURE_TILE_MAX_PIXEL_HEIGHT = 4096;

/**
 * 本地条带缓存的 WebP 编码质量：兼顾 AI OCR 文字锐度、商品色彩还原与极速编码。
 */
export const CAPTURE_TILE_WEBP_QUALITY = 0.95;

export interface CaptureCropRect {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TileGeometry {
  index: number;
  yOffset: number;
  width: number;
  height: number;
}

export interface TileDrawSegment {
  tileIndex: number;
  srcY: number;
  srcWidth: number;
  srcHeight: number;
  destY: number;
  destHeight: number;
}

export interface TileSliceRenderPlan {
  clampedStart: number;
  clampedEnd: number;
  sourceWidth: number;
  sourceHeight: number;
  outputWidth: number;
  outputHeight: number;
  clampedByCanvasLimit: boolean;
  segments: TileDrawSegment[];
}

/**
 * 约束 SnapDOM 视图框高度，防止页面滚动到底部后，SnapDOM 将 position: fixed 元素转为
 * position: absolute (top: scrollY) 时因未裁剪溢出子元素而把整图高度凭空撑大一倍。
 */
export function resolveCaptureViewBoxHeight(
  snapdomViewBoxHeight: number,
  liveDocumentCssHeight: number,
  hasCustomRootZoom = false,
): number {
  const safeVbH = Math.max(1, Math.ceil(snapdomViewBoxHeight));
  if (hasCustomRootZoom || !Number.isFinite(liveDocumentCssHeight) || liveDocumentCssHeight <= 0) {
    return safeVbH;
  }
  return Math.max(1, Math.min(safeVbH, Math.ceil(liveDocumentCssHeight)));
}

/**
 * 按整数 CSS 步长将整张视图框切分为条带裁剪窗口，保证乘以整数 scale 后无 1px 接缝。
 */
export function computeCaptureTileRects(
  viewBoxWidth: number,
  viewBoxHeight: number,
  scale: number,
  maxTilePixelHeight = CAPTURE_TILE_MAX_PIXEL_HEIGHT,
): CaptureCropRect[] {
  const safeScale = Math.max(1, Math.round(scale));
  const safeWidth = Math.max(1, Math.ceil(viewBoxWidth));
  const safeHeight = Math.max(1, Math.ceil(viewBoxHeight));
  const cssStep = Math.max(1, Math.floor(maxTilePixelHeight / safeScale));

  const rects: CaptureCropRect[] = [];
  let index = 0;
  for (let y = 0; y < safeHeight; y += cssStep) {
    rects.push({
      index,
      x: 0,
      y,
      width: safeWidth,
      height: Math.min(cssStep, safeHeight - y),
    });
    index += 1;
  }
  return rects;
}

/**
 * 计算任意垂直区间 [yStart, yEnd] 映射到分块条带上的绘制指令。
 * 目标 Y 坐标统一按整数边界对齐，避免 Canvas 2D 亚像素混合产生横向接缝线。
 */
export function planTileSliceDraws(
  tiles: readonly TileGeometry[],
  totalWidth: number,
  totalHeight: number,
  yStart: number,
  yEnd: number,
  maxEdge: number | null,
): TileSliceRenderPlan {
  const safeTotalWidth = Math.max(1, Math.round(totalWidth));
  const safeTotalHeight = Math.max(1, Math.round(totalHeight));
  const clampedStart = Math.max(0, Math.min(safeTotalHeight - 1, Math.round(yStart)));
  const clampedEnd = Math.max(clampedStart + 1, Math.min(safeTotalHeight, Math.round(yEnd)));
  const sourceHeight = Math.max(1, clampedEnd - clampedStart);

  const clampedByCanvasLimit =
    maxEdge === null && Math.max(safeTotalWidth, sourceHeight) > MAX_CANVAS_DIMENSION;
  const effectiveMaxEdge =
    maxEdge === null ? MAX_CANVAS_DIMENSION : Math.min(maxEdge, MAX_CANVAS_DIMENSION);

  const { outputWidth, outputHeight } = computeOutputDimensions(
    safeTotalWidth,
    sourceHeight,
    effectiveMaxEdge,
  );

  const segments: TileDrawSegment[] = [];

  for (let i = 0; i < tiles.length; i += 1) {
    const tile = tiles[i]!;
    const tileStart = tile.yOffset;
    const tileEnd = tile.yOffset + tile.height;
    const overlapStart = Math.max(clampedStart, tileStart);
    const overlapEnd = Math.min(clampedEnd, tileEnd);

    if (overlapEnd <= overlapStart) {
      continue;
    }

    const destStart =
      overlapStart === clampedStart
        ? 0
        : Math.round(((overlapStart - clampedStart) / sourceHeight) * outputHeight);
    const destEnd =
      overlapEnd === clampedEnd
        ? outputHeight
        : Math.round(((overlapEnd - clampedStart) / sourceHeight) * outputHeight);
    const destHeight = destEnd - destStart;

    if (destHeight <= 0) {
      continue;
    }

    segments.push({
      tileIndex: i,
      srcY: overlapStart - tileStart,
      srcWidth: tile.width,
      srcHeight: overlapEnd - overlapStart,
      destY: destStart,
      destHeight,
    });
  }

  return {
    clampedStart,
    clampedEnd,
    sourceWidth: safeTotalWidth,
    sourceHeight,
    outputWidth,
    outputHeight,
    clampedByCanvasLimit,
    segments,
  };
}

export function sumCaptureTilesBytes(tiles: readonly Pick<CaptureTile, 'blob'>[]): number {
  let total = 0;
  for (const tile of tiles) {
    total += tile.blob.size;
  }
  return total;
}

/**
 * 受控并发执行异步任务，严格保持输入顺序返回结果，遇到首个异常立即停止后续派发。
 */
export async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const limit = Math.max(1, Math.min(items.length, Math.floor(concurrency)));
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  let failed = false;
  let firstError: unknown = null;

  async function consume(): Promise<void> {
    while (!failed) {
      const current = nextIndex;
      if (current >= items.length) {
        return;
      }
      nextIndex += 1;
      try {
        results[current] = await worker(items[current]!, current);
      } catch (error) {
        if (!failed) {
          failed = true;
          firstError = error;
        }
        return;
      }
    }
  }

  // 等待全部在途并发分支落地后再抛出首个异常，避免外层 finally 过早释放共享资源
  const runners = Array.from({ length: limit }, () => consume());
  await Promise.allSettled(runners);
  if (failed) {
    throw firstError;
  }
  return results;
}
