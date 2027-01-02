import { isValidImageExportFormat } from './image-format';
import { clampPdfMarginPt, clampPdfPageWidthPt } from './pdf-export';
import {
  clampCropBounds,
  computeAutoCutPoints,
  MAX_CUSTOM_MAX_EDGE,
  MIN_CUSTOM_MAX_EDGE,
  normalizeCutPoints,
  remapDisabledIndexes,
  resolveMaxEdge,
} from './slicing';
import type { BatchSliceParamsPatch, CaptureSlicePlan, UserPreferences } from './types';

export const SLICE_PLANS_STORAGE_KEY = 'domparcel:slice-plans:v1';

const VALID_PRESET_IDS = new Set(['conservative', 'chatgpt', 'gemini', 'original', 'custom']);

export interface BatchCapturePlanTarget {
  id: string;
  pixelWidth: number;
  pixelHeight: number;
  suggestedCropBottom?: number;
}

function isFiniteNumberArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'number' && Number.isFinite(item))
  );
}

function isOptionalFiniteNumber(value: unknown): value is number | undefined {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value));
}

function isValidSlicePlan(value: unknown): value is CaptureSlicePlan {
  if (!value || typeof value !== 'object') return false;
  const plan = value as Partial<CaptureSlicePlan>;
  return (
    typeof plan.captureId === 'string' &&
    plan.captureId.length > 0 &&
    typeof plan.preset === 'string' &&
    VALID_PRESET_IDS.has(plan.preset) &&
    typeof plan.customMaxEdge === 'number' &&
    Number.isFinite(plan.customMaxEdge) &&
    typeof plan.cropTop === 'number' &&
    Number.isFinite(plan.cropTop) &&
    typeof plan.cropBottom === 'number' &&
    Number.isFinite(plan.cropBottom) &&
    isFiniteNumberArray(plan.cutPoints) &&
    isFiniteNumberArray(plan.disabledIndexes) &&
    isValidImageExportFormat(plan.imageFormat) &&
    isOptionalFiniteNumber(plan.pdfPageWidthPt) &&
    isOptionalFiniteNumber(plan.pdfMarginPt) &&
    typeof plan.updatedAt === 'number' &&
    Number.isFinite(plan.updatedAt)
  );
}

export function sanitizeSlicePlan(plan: CaptureSlicePlan): CaptureSlicePlan {
  const sanitized: CaptureSlicePlan = {
    captureId: plan.captureId,
    preset: plan.preset,
    customMaxEdge: Math.min(
      MAX_CUSTOM_MAX_EDGE,
      Math.max(MIN_CUSTOM_MAX_EDGE, Math.round(plan.customMaxEdge)),
    ),
    cropTop: plan.cropTop,
    cropBottom: plan.cropBottom,
    cutPoints: plan.cutPoints,
    disabledIndexes: plan.disabledIndexes,
    imageFormat: plan.imageFormat,
    updatedAt: plan.updatedAt,
  };
  if (plan.pdfPageWidthPt !== undefined) {
    sanitized.pdfPageWidthPt = clampPdfPageWidthPt(plan.pdfPageWidthPt);
  }
  if (plan.pdfMarginPt !== undefined) {
    sanitized.pdfMarginPt = clampPdfMarginPt(plan.pdfMarginPt);
  }
  return sanitized;
}

function readValidSlicePlanMap(raw: unknown): Record<string, CaptureSlicePlan> {
  const map: Record<string, CaptureSlicePlan> = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
      if (isValidSlicePlan(entry) && entry.captureId === id) {
        map[id] = sanitizeSlicePlan(entry);
      }
    }
  }
  return map;
}

let slicePlanSaveChain: Promise<unknown> = Promise.resolve();

export async function loadAllSlicePlans(): Promise<Record<string, CaptureSlicePlan>> {
  const result = await browser.storage.local.get(SLICE_PLANS_STORAGE_KEY);
  return readValidSlicePlanMap(result[SLICE_PLANS_STORAGE_KEY]);
}

export async function loadSlicePlan(captureId: string): Promise<CaptureSlicePlan | undefined> {
  const map = await loadAllSlicePlans();
  return map[captureId];
}

export async function listEditedCaptureIds(): Promise<Set<string>> {
  const map = await loadAllSlicePlans();
  return new Set(Object.keys(map));
}

export function removeSlicePlans(captureIds: readonly string[]): Promise<void> {
  if (captureIds.length === 0) return Promise.resolve();
  const idSet = new Set(captureIds);
  const nextTask = slicePlanSaveChain.then(async () => {
    const result = await browser.storage.local.get(SLICE_PLANS_STORAGE_KEY);
    const map = readValidSlicePlanMap(result[SLICE_PLANS_STORAGE_KEY]);
    let changed = false;
    for (const id of idSet) {
      if (id in map) {
        delete map[id];
        changed = true;
      }
    }
    if (changed) {
      await browser.storage.local.set({ [SLICE_PLANS_STORAGE_KEY]: map });
    }
  });
  slicePlanSaveChain = nextTask.catch(() => undefined);
  return nextTask;
}

export function clearAllSlicePlans(): Promise<void> {
  const nextTask = slicePlanSaveChain.then(async () => {
    await browser.storage.local.remove(SLICE_PLANS_STORAGE_KEY);
  });
  slicePlanSaveChain = nextTask.catch(() => undefined);
  return nextTask;
}

/**
 * 保存多条切片方案（不再设置固定 20 条上限，随长图 7 天过期、单条删除与清空缓存同步清理）。
 */
export function saveSlicePlans(plans: readonly CaptureSlicePlan[]): Promise<void> {
  if (plans.length === 0) return Promise.resolve();
  const nextTask = slicePlanSaveChain.then(async () => {
    const result = await browser.storage.local.get(SLICE_PLANS_STORAGE_KEY);
    const map = readValidSlicePlanMap(result[SLICE_PLANS_STORAGE_KEY]);

    for (const plan of plans) {
      map[plan.captureId] = sanitizeSlicePlan(plan);
    }

    await browser.storage.local.set({ [SLICE_PLANS_STORAGE_KEY]: map });
  });

  slicePlanSaveChain = nextTask.catch(() => undefined);
  return nextTask;
}

export function saveSlicePlan(plan: CaptureSlicePlan): Promise<void> {
  return saveSlicePlans([plan]);
}

/**
 * 为单张长图生成「套用当前参数（清晰度预设 / 自定义长边 / 图片格式 / PDF 页宽与边距）」后的无损切片方案：
 * 保留每张图各自已有的首尾裁剪；若清晰度档位未变则保留已有手工切割线与跳过状态，否则按新清晰度重新均匀切片。
 */
export function buildBatchParamSlicePlan(
  capture: BatchCapturePlanTarget,
  existingPlan: CaptureSlicePlan | undefined,
  params: BatchSliceParamsPatch,
  preferences: UserPreferences,
  now = Date.now(),
): CaptureSlicePlan {
  const bounds = existingPlan
    ? clampCropBounds(capture.pixelHeight, existingPlan.cropTop, existingPlan.cropBottom)
    : { cropTop: 0, cropBottom: Math.max(1, Math.round(capture.pixelHeight)) };

  const nextMaxEdge = resolveMaxEdge(params.preset, params.customMaxEdge);
  const existingMaxEdge = existingPlan
    ? resolveMaxEdge(existingPlan.preset, existingPlan.customMaxEdge)
    : undefined;
  const keepExistingCuts =
    existingPlan !== undefined &&
    existingPlan.preset === params.preset &&
    existingMaxEdge === nextMaxEdge;

  const cutPoints = keepExistingCuts
    ? normalizeCutPoints(existingPlan.cutPoints, bounds.cropTop, bounds.cropBottom)
    : computeAutoCutPoints(capture.pixelWidth, bounds.cropTop, bounds.cropBottom, nextMaxEdge);

  const disabledIndexes = keepExistingCuts ? [...existingPlan.disabledIndexes] : [];

  return sanitizeSlicePlan({
    captureId: capture.id,
    preset: params.preset,
    customMaxEdge: params.customMaxEdge,
    cropTop: bounds.cropTop,
    cropBottom: bounds.cropBottom,
    cutPoints,
    disabledIndexes,
    imageFormat: params.imageFormat,
    pdfPageWidthPt:
      params.pdfPageWidthPt ?? existingPlan?.pdfPageWidthPt ?? preferences.pdfPageWidthPt,
    pdfMarginPt: params.pdfMarginPt ?? existingPlan?.pdfMarginPt ?? preferences.pdfMarginPt,
    updatedAt: now,
  });
}

/**
 * 为单张长图生成「按各自 suggestedCropBottom 去底部留白」的无损切片方案；
 * 若该图没有有效底部留白建议，返回 null 表示跳过。
 */
export function buildBatchBottomTrimSlicePlan(
  capture: BatchCapturePlanTarget,
  existingPlan: CaptureSlicePlan | undefined,
  preferences: UserPreferences,
  now = Date.now(),
): CaptureSlicePlan | null {
  const suggested = capture.suggestedCropBottom;
  if (
    typeof suggested !== 'number' ||
    !Number.isFinite(suggested) ||
    suggested <= 0 ||
    suggested >= capture.pixelHeight
  ) {
    return null;
  }

  const preset = existingPlan?.preset ?? preferences.defaultPreset;
  const customMaxEdge = existingPlan?.customMaxEdge ?? preferences.customMaxEdge;
  const maxEdge = resolveMaxEdge(preset, customMaxEdge);

  const prevBounds = existingPlan
    ? clampCropBounds(capture.pixelHeight, existingPlan.cropTop, existingPlan.cropBottom)
    : { cropTop: 0, cropBottom: Math.max(1, Math.round(capture.pixelHeight)) };

  const nextBounds = clampCropBounds(capture.pixelHeight, prevBounds.cropTop, suggested);
  if (nextBounds.cropBottom >= capture.pixelHeight) {
    return null;
  }

  let cutPoints: number[];
  let disabledIndexes: number[];
  if (existingPlan) {
    cutPoints = normalizeCutPoints(
      existingPlan.cutPoints,
      nextBounds.cropTop,
      nextBounds.cropBottom,
    );
    disabledIndexes = [
      ...remapDisabledIndexes(
        prevBounds.cropTop,
        prevBounds.cropBottom,
        existingPlan.cutPoints,
        new Set(existingPlan.disabledIndexes),
        nextBounds.cropTop,
        nextBounds.cropBottom,
        cutPoints,
      ),
    ];
  } else {
    cutPoints = computeAutoCutPoints(
      capture.pixelWidth,
      nextBounds.cropTop,
      nextBounds.cropBottom,
      maxEdge,
    );
    disabledIndexes = [];
  }

  return sanitizeSlicePlan({
    captureId: capture.id,
    preset,
    customMaxEdge,
    cropTop: nextBounds.cropTop,
    cropBottom: nextBounds.cropBottom,
    cutPoints,
    disabledIndexes,
    imageFormat: existingPlan?.imageFormat ?? preferences.imageFormat,
    pdfPageWidthPt: existingPlan?.pdfPageWidthPt ?? preferences.pdfPageWidthPt,
    pdfMarginPt: existingPlan?.pdfMarginPt ?? preferences.pdfMarginPt,
    updatedAt: now,
  });
}
