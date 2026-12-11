import { sanitizeFilename } from './platform';
import { MAX_CANVAS_DIMENSION } from './renderer';
import {
  buildSliceSegments,
  clampCropBounds,
  computeAutoCutPoints,
  computeOutputDimensions,
  resolveMaxEdge,
} from './slicing';
import type {
  CaptureRecord,
  CaptureSlicePlan,
  ImageExportFormat,
  SliceSegment,
  UserPreferences,
} from './types';

export interface PasteFilePayload {
  name: string;
  mimeType: string;
  bytes: Uint8Array<ArrayBuffer>;
}

export interface ResolvedPastePlan {
  enabledSlices: SliceSegment[];
  maxEdge: number | null;
  imageFormat: ImageExportFormat;
  jpegQuality: number;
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
    jpegQuality: matchedPlan?.jpegQuality ?? preferences.jpegQuality,
  };
}

async function renderBitmapRegion(
  bitmap: ImageBitmap,
  yStart: number,
  yEnd: number,
  maxEdge: number | null,
  format: ImageExportFormat,
  jpegQuality: number,
): Promise<{
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: string;
}> {
  const sourceWidth = Math.max(1, bitmap.width);
  const clampedStart = Math.max(0, Math.min(bitmap.height - 1, Math.round(yStart)));
  const clampedEnd = Math.max(clampedStart + 1, Math.min(bitmap.height, Math.round(yEnd)));
  const sourceHeight = Math.max(1, clampedEnd - clampedStart);

  const effectiveMaxEdge =
    maxEdge === null ? MAX_CANVAS_DIMENSION : Math.min(maxEdge, MAX_CANVAS_DIMENSION);

  const { outputWidth, outputHeight } = computeOutputDimensions(
    sourceWidth,
    sourceHeight,
    effectiveMaxEdge,
  );

  const canvas = new OffscreenCanvas(outputWidth, outputHeight);
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('后台渲染上下文创建失败，请稍后重试。');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (format === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outputWidth, outputHeight);
    }

    ctx.drawImage(
      bitmap,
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
    const blob = await canvas.convertToBlob({
      type: mimeType,
      quality: format === 'jpeg' ? jpegQuality : undefined,
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());

    return { bytes, mimeType };
  } finally {
    // 主动释放 OffscreenCanvas 像素缓冲，避免超长图连续切片触发 Service Worker 内存峰值
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function buildPasteSlicesForCapture(
  capture: CaptureRecord,
  preferences: UserPreferences,
  savedPlan?: CaptureSlicePlan,
): Promise<BuiltPasteBundle> {
  const baseName = sanitizeFilename(capture.title);
  const bitmap = await createImageBitmap(capture.imageBlob);

  try {
    const normalizedCapture = {
      id: capture.id,
      pixelWidth: bitmap.width || capture.pixelWidth,
      pixelHeight: bitmap.height || capture.pixelHeight,
    };
    const plan = resolvePastePlan(normalizedCapture, preferences, savedPlan);
    const ext = plan.imageFormat === 'png' ? 'png' : 'jpg';
    const files: PasteFilePayload[] = [];
    const total = plan.enabledSlices.length;

    for (let i = 0; i < total; i += 1) {
      const slice = plan.enabledSlices[i]!;
      const rendered = await renderBitmapRegion(
        bitmap,
        slice.yStart,
        slice.yEnd,
        plan.maxEdge,
        plan.imageFormat,
        plan.jpegQuality,
      );
      const suffix = total > 1 ? `-${String(i + 1).padStart(2, '0')}` : '';
      files.push({
        name: `${baseName}${suffix}.${ext}`,
        mimeType: rendered.mimeType,
        bytes: rendered.bytes,
      });
    }

    return {
      files,
      sliceCount: total,
      captureTitle: capture.title,
    };
  } finally {
    bitmap.close();
  }
}
