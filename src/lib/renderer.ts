import { computeOutputDimensions } from './slicing';
import type { ImageExportFormat } from './types';

export interface RenderedImage {
  blob: Blob;
  bytes: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
  format: ImageExportFormat;
  /** 当未指定 maxEdge 但源图超出浏览器 Canvas 安全上限而被缩放时为 true */
  clampedByCanvasLimit: boolean;
}

/**
 * 浏览器 Canvas 单边安全上限，防止超长单页导出时出现静默黑图。
 */
export const MAX_CANVAS_DIMENSION = 16000;

export async function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  return img;
}

export async function renderRegion(
  sourceImage: HTMLImageElement,
  yStart: number,
  yEnd: number,
  maxEdge: number | null,
  format: ImageExportFormat,
  jpegQuality = 0.92,
): Promise<RenderedImage> {
  const sourceWidth = Math.max(1, sourceImage.naturalWidth);
  const clampedStart = Math.max(0, Math.min(sourceImage.naturalHeight - 1, Math.round(yStart)));
  const clampedEnd = Math.max(
    clampedStart + 1,
    Math.min(sourceImage.naturalHeight, Math.round(yEnd)),
  );
  const sourceHeight = Math.max(1, clampedEnd - clampedStart);

  const clampedByCanvasLimit =
    maxEdge === null && Math.max(sourceWidth, sourceHeight) > MAX_CANVAS_DIMENSION;
  const effectiveMaxEdge =
    maxEdge === null ? MAX_CANVAS_DIMENSION : Math.min(maxEdge, MAX_CANVAS_DIMENSION);

  const { outputWidth, outputHeight } = computeOutputDimensions(
    sourceWidth,
    sourceHeight,
    effectiveMaxEdge,
  );

  const canvas = document.createElement('canvas');
  canvas.width = outputWidth;
  canvas.height = outputHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('浏览器无法创建图像画布上下文。');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (format === 'jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outputWidth, outputHeight);
  }

  ctx.drawImage(
    sourceImage,
    0,
    clampedStart,
    sourceWidth,
    sourceHeight,
    0,
    0,
    outputWidth,
    outputHeight,
  );

  const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (!result) {
          reject(new Error('图片编码失败，请尝试缩小导出尺寸后重试。'));
          return;
        }
        resolve(result);
      },
      mimeType,
      format === 'jpeg' ? jpegQuality : undefined,
    );
  });

  const buffer = await blob.arrayBuffer();
  return {
    blob,
    bytes: new Uint8Array(buffer),
    width: outputWidth,
    height: outputHeight,
    format,
    clampedByCanvasLimit,
  };
}

export async function copyPngToClipboard(blob: Blob): Promise<void> {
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
