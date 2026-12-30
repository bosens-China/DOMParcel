import { getImageFormatMeta, LOSSY_IMAGE_QUALITY } from './image-format';
import type { WorkerSlicePart } from './slice-encode.worker';
import { encodeSliceWithWorkerPool, isSliceWorkerSupported } from './slice-worker-pool';
import {
  MAX_CANVAS_DIMENSION,
  planTileMultiRangeDraws,
  planTileSliceDraws,
  type TileSliceRenderPlan,
  type VerticalRange,
} from './tile-layout';
import type { CaptureTile, ImageExportFormat } from './types';

export { LOSSY_IMAGE_QUALITY, MAX_CANVAS_DIMENSION };

export interface LoadedCaptureTile {
  index: number;
  yOffset: number;
  width: number;
  height: number;
  blob: Blob;
  url: string;
  image: HTMLImageElement;
}

export interface RenderedImage {
  blob: Blob;
  bytes: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
  format: ImageExportFormat;
  /** 当未指定 maxEdge 但源图超出浏览器 Canvas 安全上限而被缩放时为 true */
  clampedByCanvasLimit: boolean;
}

export interface RegionRenderRequest {
  yStart: number;
  yEnd: number;
  maxEdge: number | null;
  format: ImageExportFormat;
  jpegQuality?: number;
}

export async function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  return img;
}

/**
 * 并行解码所有捕获条带并分配 Object URL；若中途报错则自动回收已分配的 URL。
 */
export async function loadCaptureTiles(tiles: readonly CaptureTile[]): Promise<{
  loadedTiles: LoadedCaptureTile[];
  urls: string[];
  pixelWidth: number;
  pixelHeight: number;
}> {
  const urls: string[] = [];
  try {
    const decoded = await Promise.all(
      tiles.map(async (tile, idx) => {
        const url = URL.createObjectURL(tile.blob);
        urls.push(url);
        const image = await loadImageFromUrl(url);
        return {
          index: idx,
          width: image.naturalWidth || tile.width,
          height: image.naturalHeight || tile.height,
          blob: tile.blob,
          url,
          image,
        };
      }),
    );

    const loadedTiles: LoadedCaptureTile[] = [];
    let currentY = 0;
    for (const item of decoded) {
      loadedTiles.push({
        ...item,
        yOffset: currentY,
      });
      currentY += item.height;
    }

    const pixelWidth = loadedTiles[0]?.width ?? 1;
    const pixelHeight = Math.max(1, currentY);

    return { loadedTiles, urls, pixelWidth, pixelHeight };
  } catch (error) {
    for (const url of urls) {
      URL.revokeObjectURL(url);
    }
    throw error;
  }
}

/**
 * 在主线程 2D Canvas 上按计划绘制对应条带片段（供缩略图预览与无 Worker 环境降级共用）。
 */
export function drawPlannedSegmentsToContext(
  ctx: CanvasRenderingContext2D,
  tiles: readonly LoadedCaptureTile[],
  plan: TileSliceRenderPlan,
  fillWhiteBackground = false,
): void {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (fillWhiteBackground) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, plan.outputWidth, plan.outputHeight);
  }

  for (const seg of plan.segments) {
    const tile = tiles[seg.tileIndex];
    if (!tile) continue;
    ctx.drawImage(
      tile.image,
      0,
      seg.srcY,
      seg.srcWidth,
      seg.srcHeight,
      0,
      seg.destY,
      plan.outputWidth,
      seg.destHeight,
    );
  }
}

async function renderPlanOnMainThread(
  tiles: readonly LoadedCaptureTile[],
  plan: TileSliceRenderPlan,
  format: ImageExportFormat,
  jpegQuality: number,
): Promise<RenderedImage> {
  const canvas = document.createElement('canvas');
  canvas.width = plan.outputWidth;
  canvas.height = plan.outputHeight;

  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('无法创建绘图画布，请重试。');
    }

    drawPlannedSegmentsToContext(ctx, tiles, plan, format === 'jpeg');

    const formatMeta = getImageFormatMeta(format);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (!result) {
            reject(new Error('图片编码失败，请尝试缩小导出尺寸后重试。'));
            return;
          }
          resolve(result);
        },
        formatMeta.mimeType,
        formatMeta.lossy ? jpegQuality : undefined,
      );
    });

    const buffer = await blob.arrayBuffer();
    return {
      blob,
      bytes: new Uint8Array(buffer),
      width: plan.outputWidth,
      height: plan.outputHeight,
      format,
      clampedByCanvasLimit: plan.clampedByCanvasLimit,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function prepareWorkerParts(
  tiles: readonly LoadedCaptureTile[],
  plan: TileSliceRenderPlan,
): Promise<{ outputWidth: number; outputHeight: number; parts: WorkerSlicePart[] }> {
  const parts: WorkerSlicePart[] = [];
  try {
    for (const seg of plan.segments) {
      const tile = tiles[seg.tileIndex];
      if (!tile) continue;
      const bitmap = await createImageBitmap(tile.image, 0, seg.srcY, seg.srcWidth, seg.srcHeight);
      parts.push({
        bitmap,
        destY: seg.destY,
        destHeight: seg.destHeight,
      });
    }
    return {
      outputWidth: plan.outputWidth,
      outputHeight: plan.outputHeight,
      parts,
    };
  } catch (error) {
    for (const part of parts) {
      try {
        part.bitmap.close();
      } catch {
        // 忽略重复关闭
      }
    }
    throw error;
  }
}

async function renderPlannedTileSlice(
  tiles: readonly LoadedCaptureTile[],
  plan: TileSliceRenderPlan,
  format: ImageExportFormat,
  quality: number,
): Promise<RenderedImage> {
  if (isSliceWorkerSupported()) {
    try {
      const encoded = await encodeSliceWithWorkerPool(
        () => prepareWorkerParts(tiles, plan),
        format,
        quality,
      );
      const bytes = new Uint8Array(encoded.buffer);
      const blob = new Blob([bytes], { type: encoded.mimeType });
      return {
        blob,
        bytes,
        width: encoded.width,
        height: encoded.height,
        format,
        clampedByCanvasLimit: plan.clampedByCanvasLimit,
      };
    } catch (error) {
      if (!(error instanceof Error && error.message === 'WORKER_UNAVAILABLE')) {
        throw error;
      }
    }
  }

  return renderPlanOnMainThread(tiles, plan, format, quality);
}

export async function renderRegion(
  tiles: readonly LoadedCaptureTile[],
  totalWidth: number,
  totalHeight: number,
  yStart: number,
  yEnd: number,
  maxEdge: number | null,
  format: ImageExportFormat,
  jpegQuality = LOSSY_IMAGE_QUALITY,
): Promise<RenderedImage> {
  const plan = planTileSliceDraws(tiles, totalWidth, totalHeight, yStart, yEnd, maxEdge);
  return renderPlannedTileSlice(tiles, plan, format, jpegQuality);
}

export async function renderRanges(
  tiles: readonly LoadedCaptureTile[],
  totalWidth: number,
  totalHeight: number,
  ranges: readonly VerticalRange[],
  maxEdge: number | null,
  format: ImageExportFormat,
  quality = LOSSY_IMAGE_QUALITY,
): Promise<RenderedImage> {
  const plan = planTileMultiRangeDraws(tiles, totalWidth, totalHeight, ranges, maxEdge);
  return renderPlannedTileSlice(tiles, plan, format, quality);
}

/**
 * 利用工作台 Web Worker 池并行渲染与编码多张切片，结果顺序与请求严格一致。
 */
export function renderRegionsParallel(
  tiles: readonly LoadedCaptureTile[],
  totalWidth: number,
  totalHeight: number,
  requests: readonly RegionRenderRequest[],
): Promise<RenderedImage[]> {
  return Promise.all(
    requests.map((req) =>
      renderRegion(
        tiles,
        totalWidth,
        totalHeight,
        req.yStart,
        req.yEnd,
        req.maxEdge,
        req.format,
        req.jpegQuality ?? LOSSY_IMAGE_QUALITY,
      ),
    ),
  );
}

export async function copyPngToClipboard(blob: Blob | Promise<Blob>): Promise<void> {
  if (!navigator.clipboard?.write) {
    throw new Error('当前浏览器环境不支持图片剪贴板写入。');
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
