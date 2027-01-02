import { getImageFormatMeta, LOSSY_IMAGE_QUALITY } from './image-format';
import {
  buildMultiPagePdf,
  clampPdfMarginPt,
  clampPdfPageWidthPt,
  type PdfImageInput,
} from './pdf-export';
import { sanitizeFilename } from './platform';
import {
  buildSliceSegments,
  clampCropBounds,
  computeAutoCutPoints,
  resolveMaxEdge,
} from './slicing';
import { planTileSliceDraws, runWithConcurrency, type TileSliceRenderPlan } from './tile-layout';
import type {
  CaptureRecord,
  CaptureSlicePlan,
  CaptureTile,
  ImageExportFormat,
  PastePayloadMode,
  SliceSegment,
  UserPreferences,
} from './types';

export type { PastePayloadMode };

const PASTE_ENCODE_CONCURRENCY = 3;

export interface PasteFilePayload {
  name: string;
  mimeType: string;
  bytes: Uint8Array<ArrayBuffer>;
}

export interface RenderedPasteSlice {
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: string;
  width: number;
  height: number;
}

export interface ResolvedPastePlan {
  enabledSlices: SliceSegment[];
  maxEdge: number | null;
  imageFormat: ImageExportFormat;
  pdfPageWidthPt: number;
  pdfMarginPt: number;
}

export interface BuiltPasteBundle {
  files: PasteFilePayload[];
  sliceCount: number;
  captureTitle: string;
}

export function resolvePastePlan(
  capture: Pick<CaptureRecord, 'id' | 'pixelWidth' | 'pixelHeight'>,
  preferences: UserPreferences,
  savedPlan?: CaptureSlicePlan,
): ResolvedPastePlan {
  const matchedPlan = savedPlan && savedPlan.captureId === capture.id ? savedPlan : undefined;

  const preset = matchedPlan?.preset ?? preferences.defaultPreset;
  const customMaxEdge = matchedPlan?.customMaxEdge ?? preferences.customMaxEdge;
  const maxEdge = resolveMaxEdge(preset, customMaxEdge);

  const bounds = matchedPlan
    ? clampCropBounds(capture.pixelHeight, matchedPlan.cropTop, matchedPlan.cropBottom)
    : { cropTop: 0, cropBottom: Math.max(1, Math.round(capture.pixelHeight)) };

  const cutPoints = matchedPlan
    ? matchedPlan.cutPoints
    : computeAutoCutPoints(capture.pixelWidth, bounds.cropTop, bounds.cropBottom, maxEdge);

  const disabledSet = new Set<number>(matchedPlan?.disabledIndexes ?? []);
  const allSlices = buildSliceSegments(
    capture.pixelWidth,
    bounds.cropTop,
    bounds.cropBottom,
    cutPoints,
    maxEdge,
    disabledSet,
  );
  const enabledSlices = allSlices.filter((slice) => slice.enabled);

  if (enabledSlices.length === 0) {
    throw new Error('当前没有启用的切片可粘贴，请在工作台中至少保留一张切片。');
  }

  return {
    enabledSlices,
    maxEdge,
    imageFormat: matchedPlan?.imageFormat ?? preferences.imageFormat,
    pdfPageWidthPt: clampPdfPageWidthPt(
      matchedPlan?.pdfPageWidthPt ?? preferences.pdfPageWidthPt,
      preferences.pdfPageWidthPt,
    ),
    pdfMarginPt: clampPdfMarginPt(
      matchedPlan?.pdfMarginPt ?? preferences.pdfMarginPt,
      preferences.pdfMarginPt,
    ),
  };
}

interface TileBitmapLeasePool {
  acquire: (tileIndex: number) => Promise<ImageBitmap>;
  release: (tileIndex: number) => void;
  closeAll: () => Promise<void>;
}

function createTileBitmapLeasePool(
  tiles: readonly CaptureTile[],
  slicePlans: readonly TileSliceRenderPlan[],
): TileBitmapLeasePool {
  const remainingRefs = new Map<number, number>();
  for (const plan of slicePlans) {
    for (const seg of plan.segments) {
      remainingRefs.set(seg.tileIndex, (remainingRefs.get(seg.tileIndex) ?? 0) + 1);
    }
  }

  const bitmapTasks = new Map<number, Promise<ImageBitmap>>();
  let closed = false;

  return {
    acquire(tileIndex: number): Promise<ImageBitmap> {
      if (closed) {
        return Promise.reject(new Error('切片处理已中止，请重试。'));
      }
      const existing = bitmapTasks.get(tileIndex);
      if (existing) return existing;

      const tile = tiles[tileIndex];
      if (!tile) {
        return Promise.reject(new Error(`缺少第 ${tileIndex + 1} 块长图数据。`));
      }

      const task = createImageBitmap(tile.blob);
      bitmapTasks.set(tileIndex, task);
      return task;
    },

    release(tileIndex: number): void {
      if (closed) return;
      const left = (remainingRefs.get(tileIndex) ?? 1) - 1;
      if (left > 0) {
        remainingRefs.set(tileIndex, left);
        return;
      }
      remainingRefs.delete(tileIndex);
      const task = bitmapTasks.get(tileIndex);
      if (task) {
        bitmapTasks.delete(tileIndex);
        void task
          .then((bmp) => {
            bmp.close();
          })
          .catch(() => undefined);
      }
    },

    async closeAll(): Promise<void> {
      closed = true;
      const pending = [...bitmapTasks.values()];
      bitmapTasks.clear();
      remainingRefs.clear();
      const settled = await Promise.allSettled(pending);
      for (const item of settled) {
        if (item.status === 'fulfilled') {
          try {
            item.value.close();
          } catch {
            // 忽略已关闭位图
          }
        }
      }
    },
  };
}

async function renderPlannedSliceInServiceWorker(
  renderPlan: TileSliceRenderPlan,
  leasePool: TileBitmapLeasePool,
  format: ImageExportFormat,
): Promise<RenderedPasteSlice> {
  const { outputWidth, outputHeight, segments } = renderPlan;
  const canvas = new OffscreenCanvas(outputWidth, outputHeight);

  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('无法创建绘图画布，请稍后重试。');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (format === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outputWidth, outputHeight);
    }

    for (const seg of segments) {
      try {
        const bitmap = await leasePool.acquire(seg.tileIndex);
        ctx.drawImage(
          bitmap,
          0,
          seg.srcY,
          seg.srcWidth,
          seg.srcHeight,
          0,
          seg.destY,
          outputWidth,
          seg.destHeight,
        );
      } finally {
        leasePool.release(seg.tileIndex);
      }
    }

    const formatMeta = getImageFormatMeta(format);
    const blob = await canvas.convertToBlob({
      type: formatMeta.mimeType,
      quality: formatMeta.lossy ? LOSSY_IMAGE_QUALITY : undefined,
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());

    return {
      bytes,
      mimeType: blob.type || formatMeta.mimeType,
      width: outputWidth,
      height: outputHeight,
    };
  } finally {
    // 主动释放 OffscreenCanvas 像素缓冲，避免超长图连续切片触发 Service Worker 内存峰值
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function renderCaptureSlicesInServiceWorker(
  capture: CaptureRecord,
  plan: ResolvedPastePlan,
  format: ImageExportFormat,
): Promise<RenderedPasteSlice[]> {
  const slicePlans = plan.enabledSlices.map((slice) =>
    planTileSliceDraws(
      capture.tiles,
      capture.pixelWidth,
      capture.pixelHeight,
      slice.yStart,
      slice.yEnd,
      plan.maxEdge,
    ),
  );

  const leasePool = createTileBitmapLeasePool(capture.tiles, slicePlans);

  try {
    return await runWithConcurrency(slicePlans, PASTE_ENCODE_CONCURRENCY, (renderPlan) =>
      renderPlannedSliceInServiceWorker(renderPlan, leasePool, format),
    );
  } finally {
    await leasePool.closeAll();
  }
}

export async function buildPasteSlicesForCapture(
  capture: CaptureRecord,
  preferences: UserPreferences,
  savedPlan?: CaptureSlicePlan,
  formatOverride?: ImageExportFormat,
): Promise<BuiltPasteBundle> {
  const baseName = sanitizeFilename(capture.title);
  const plan = resolvePastePlan(capture, preferences, savedPlan);
  const effectiveFormat = formatOverride ?? plan.imageFormat;
  const ext = getImageFormatMeta(effectiveFormat).extension;
  const renderedSlices = await renderCaptureSlicesInServiceWorker(capture, plan, effectiveFormat);
  const total = renderedSlices.length;

  const files: PasteFilePayload[] = renderedSlices.map((rendered, i) => {
    const suffix = total > 1 ? `-${String(i + 1).padStart(2, '0')}` : '';
    return {
      name: `${baseName}${suffix}.${ext}`,
      mimeType: rendered.mimeType,
      bytes: rendered.bytes,
    };
  });

  return {
    files,
    sliceCount: total,
    captureTitle: capture.title,
  };
}

export async function assemblePastePdfBundle(
  renderedSlices: readonly RenderedPasteSlice[],
  captureTitle: string,
  preferences: Pick<UserPreferences, 'pdfPageWidthPt' | 'pdfMarginPt'>,
): Promise<BuiltPasteBundle> {
  const baseName = sanitizeFilename(captureTitle);
  const pages: PdfImageInput[] = renderedSlices.map((rendered) => {
    if (rendered.mimeType !== 'image/png' && rendered.mimeType !== 'image/jpeg') {
      throw new Error(`不支持嵌入 PDF 的图片格式：${rendered.mimeType}`);
    }
    return {
      bytes: rendered.bytes,
      format: rendered.mimeType === 'image/png' ? 'png' : 'jpeg',
      width: rendered.width,
      height: rendered.height,
    };
  });

  const pdfBytes = await buildMultiPagePdf(pages, {
    pageWidthPt: preferences.pdfPageWidthPt,
    marginPt: preferences.pdfMarginPt,
    title: captureTitle,
  });

  return {
    files: [
      {
        name: `${baseName}.pdf`,
        mimeType: 'application/pdf',
        bytes: pdfBytes,
      },
    ],
    sliceCount: pages.length,
    captureTitle,
  };
}

export async function buildPastePdfForCapture(
  capture: CaptureRecord,
  preferences: UserPreferences,
  savedPlan?: CaptureSlicePlan,
): Promise<BuiltPasteBundle> {
  const plan = resolvePastePlan(capture, preferences, savedPlan);
  const renderedSlices = await renderCaptureSlicesInServiceWorker(capture, plan, 'jpeg');
  return assemblePastePdfBundle(renderedSlices, capture.title, {
    pdfPageWidthPt: plan.pdfPageWidthPt,
    pdfMarginPt: plan.pdfMarginPt,
  });
}
