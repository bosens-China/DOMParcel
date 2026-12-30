import type { SlicePresetId, SliceSegment } from './types';

export interface SlicePresetConfig {
  id: SlicePresetId;
  label: string;
  shortLabel: string;
  description: string;
  maxEdge: number | null;
}

export const SLICE_PRESETS: readonly SlicePresetConfig[] = [
  {
    id: 'conservative',
    label: '通用高清 · 1568 px（推荐）',
    shortLabel: '1568 px 通用',
    description: '兼顾 Claude / ChatGPT / Gemini，小字参数清晰可读',
    maxEdge: 1568,
  },
  {
    id: 'chatgpt',
    label: 'ChatGPT / Gemini · 2048 px',
    shortLabel: '2048 px 均衡',
    description: '控制在 ChatGPT 清晰度上限内，切片张数更少',
    maxEdge: 2048,
  },
  {
    id: 'gemini',
    label: 'Gemini 大图 · 3072 px',
    shortLabel: '3072 px 长图',
    description: '适合主要交给 Gemini 分析的超长页面',
    maxEdge: 3072,
  },
  {
    id: 'original',
    label: '不切分（完整长图）',
    shortLabel: '整张不切',
    description: '保持完整单张长图，不自动切片',
    maxEdge: null,
  },
  {
    id: 'custom',
    label: '自定义尺寸上限',
    shortLabel: '自定义',
    description: '手动指定每张切片长边像素上限',
    maxEdge: 1568,
  },
] as const;

export const MIN_SLICE_HEIGHT_PX = 80;
export const MIN_CUSTOM_MAX_EDGE = 512;
export const MAX_CUSTOM_MAX_EDGE = 8000;

export function resolveMaxEdge(preset: SlicePresetId, customMaxEdge: number): number | null {
  if (preset === 'original') return null;
  if (preset === 'custom') {
    const safe = Number.isFinite(customMaxEdge) ? Math.round(customMaxEdge) : 1568;
    return Math.min(MAX_CUSTOM_MAX_EDGE, Math.max(MIN_CUSTOM_MAX_EDGE, safe));
  }
  const found = SLICE_PRESETS.find((item) => item.id === preset);
  return found ? found.maxEdge : 1568;
}

export function computeOutputDimensions(
  sourceWidth: number,
  sourceHeight: number,
  maxEdge: number | null,
): { outputWidth: number; outputHeight: number; scaleRatio: number } {
  const safeWidth = Math.max(1, Math.round(sourceWidth));
  const safeHeight = Math.max(1, Math.round(sourceHeight));

  if (maxEdge === null) {
    return { outputWidth: safeWidth, outputHeight: safeHeight, scaleRatio: 1 };
  }

  const longest = Math.max(safeWidth, safeHeight);
  if (longest <= maxEdge) {
    return { outputWidth: safeWidth, outputHeight: safeHeight, scaleRatio: 1 };
  }

  const scaleRatio = maxEdge / longest;
  return {
    outputWidth: Math.max(1, Math.round(safeWidth * scaleRatio)),
    outputHeight: Math.max(1, Math.round(safeHeight * scaleRatio)),
    scaleRatio,
  };
}

/**
 * 判断该切片导出后是否仍保持 AI 可清晰识别的字号宽度：
 * 若用户手动合并出过长切片，受长边上限约束时宽度会被过度压窄，应提示而非误标“AI 高清”。
 */
export function isSliceAiClear(
  slice: Pick<SliceSegment, 'outputWidth' | 'outputHeight'>,
  sourceImageWidth: number,
  maxEdge: number | null,
): boolean {
  if (maxEdge === null) {
    return Math.max(slice.outputWidth, slice.outputHeight) <= 2048;
  }
  const idealWidth = Math.min(Math.max(1, Math.round(sourceImageWidth)), maxEdge);
  return slice.outputWidth >= Math.round(idealWidth * 0.75);
}

/**
 * 在 [cropTop, cropBottom] 内计算均匀切割线位置。
 *
 * 几何约束：切片源尺寸 (W × h) 缩放到 maxEdge 时，只要 h <= max(maxEdge, W)：
 * - 1x 屏幕（W <= maxEdge）：高度 <= maxEdge，1:1 无损输出；
 * - 2x Retina 屏幕（W > maxEdge）：按 maxEdge / W 等比缩放到满宽 maxEdge，避免切成过扁的细条。
 */
export function computeAutoCutPoints(
  imageWidth: number,
  cropTop: number,
  cropBottom: number,
  maxEdge: number | null,
): number[] {
  const span = Math.max(0, Math.round(cropBottom - cropTop));
  if (maxEdge === null || span <= 0) {
    return [];
  }

  const maxSourceSliceHeight = Math.max(maxEdge, Math.round(imageWidth));
  if (span <= maxSourceSliceHeight) {
    return [];
  }

  const sliceCount = Math.ceil(span / maxSourceSliceHeight);
  const cuts: number[] = [];

  for (let i = 1; i < sliceCount; i += 1) {
    const y = Math.round(cropTop + (span * i) / sliceCount);
    cuts.push(y);
  }

  return cuts;
}

export function normalizeCutPoints(
  cutPoints: number[],
  cropTop: number,
  cropBottom: number,
  minSliceHeight = MIN_SLICE_HEIGHT_PX,
): number[] {
  const sorted = [...cutPoints]
    .map((y) => Math.round(y))
    .filter((y) => y >= cropTop + minSliceHeight && y <= cropBottom - minSliceHeight)
    .sort((a, b) => a - b);

  const normalized: number[] = [];
  for (const y of sorted) {
    const prev = normalized.length > 0 ? normalized[normalized.length - 1]! : cropTop;
    if (y - prev >= minSliceHeight && cropBottom - y >= minSliceHeight) {
      normalized.push(y);
    }
  }
  return normalized;
}

export function moveCutPoint(
  cutPoints: number[],
  cutIndex: number,
  nextY: number,
  cropTop: number,
  cropBottom: number,
  minSliceHeight = MIN_SLICE_HEIGHT_PX,
): number[] {
  if (cutIndex < 0 || cutIndex >= cutPoints.length) return cutPoints;

  const lowerBound = (cutIndex === 0 ? cropTop : cutPoints[cutIndex - 1]!) + minSliceHeight;
  const upperBound =
    (cutIndex === cutPoints.length - 1 ? cropBottom : cutPoints[cutIndex + 1]!) - minSliceHeight;

  if (lowerBound > upperBound) return cutPoints;

  const clamped = Math.min(upperBound, Math.max(lowerBound, Math.round(nextY)));
  const updated = [...cutPoints];
  updated[cutIndex] = clamped;
  return updated;
}

export function insertCutPoint(
  cutPoints: number[],
  targetY: number,
  cropTop: number,
  cropBottom: number,
  minSliceHeight = MIN_SLICE_HEIGHT_PX,
): number[] {
  const rounded = Math.round(targetY);
  const boundaries = [cropTop, ...cutPoints, cropBottom];

  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const segStart = boundaries[i]!;
    const segEnd = boundaries[i + 1]!;
    if (rounded >= segStart && rounded <= segEnd) {
      if (segEnd - segStart < minSliceHeight * 2) {
        return cutPoints;
      }
      const clamped = Math.min(
        segEnd - minSliceHeight,
        Math.max(segStart + minSliceHeight, rounded),
      );
      return [...cutPoints.slice(0, i), clamped, ...cutPoints.slice(i)];
    }
  }

  return cutPoints;
}

export function clampCropBounds(
  imageHeight: number,
  nextTop: number,
  nextBottom: number,
  minSliceHeight = MIN_SLICE_HEIGHT_PX,
): { cropTop: number; cropBottom: number } {
  const maxH = Math.max(1, Math.round(imageHeight));
  const effectiveMin = Math.min(minSliceHeight, maxH);

  let cropTop = Math.max(0, Math.min(maxH - effectiveMin, Math.round(nextTop)));
  const cropBottom = Math.min(maxH, Math.max(cropTop + effectiveMin, Math.round(nextBottom)));

  if (cropBottom - cropTop < effectiveMin) {
    cropTop = Math.max(0, cropBottom - effectiveMin);
  }

  return { cropTop, cropBottom };
}

export function buildSliceSegments(
  imageWidth: number,
  cropTop: number,
  cropBottom: number,
  cutPoints: number[],
  maxEdge: number | null,
  disabledIndexes: ReadonlySet<number> = new Set(),
): SliceSegment[] {
  const validCuts = normalizeCutPoints(cutPoints, cropTop, cropBottom, 1);
  const boundaries = [Math.round(cropTop), ...validCuts, Math.round(cropBottom)];
  const segments: SliceSegment[] = [];

  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const yStart = boundaries[i]!;
    const yEnd = boundaries[i + 1]!;
    const sourceHeight = Math.max(1, yEnd - yStart);
    const { outputWidth, outputHeight } = computeOutputDimensions(
      imageWidth,
      sourceHeight,
      maxEdge,
    );

    segments.push({
      index: i,
      yStart,
      yEnd,
      sourceHeight,
      outputWidth,
      outputHeight,
      enabled: !disabledIndexes.has(i),
    });
  }

  return segments;
}

/**
 * 切割线增删或首尾裁剪变化后，按旧禁用区间在新切片中的覆盖占比映射禁用索引，
 * 避免新增/删除单条切割线或微调裁剪时意外清空已跳过的切片状态。
 */
export function remapDisabledIndexes(
  prevCropTop: number,
  prevCropBottom: number,
  prevCutPoints: number[],
  prevDisabledIndexes: ReadonlySet<number>,
  nextCropTop: number,
  nextCropBottom: number,
  nextCutPoints: number[],
): Set<number> {
  if (prevDisabledIndexes.size === 0) {
    return new Set();
  }

  const prevCuts = normalizeCutPoints(prevCutPoints, prevCropTop, prevCropBottom, 1);
  const prevBounds = [Math.round(prevCropTop), ...prevCuts, Math.round(prevCropBottom)];
  const disabledRanges: Array<{ yStart: number; yEnd: number }> = [];

  for (let i = 0; i < prevBounds.length - 1; i += 1) {
    if (!prevDisabledIndexes.has(i)) continue;
    const yStart = prevBounds[i]!;
    const yEnd = prevBounds[i + 1]!;
    if (yEnd > yStart) {
      disabledRanges.push({ yStart, yEnd });
    }
  }

  if (disabledRanges.length === 0) {
    return new Set();
  }

  const nextCuts = normalizeCutPoints(nextCutPoints, nextCropTop, nextCropBottom, 1);
  const nextBounds = [Math.round(nextCropTop), ...nextCuts, Math.round(nextCropBottom)];
  const nextDisabled = new Set<number>();

  for (let i = 0; i < nextBounds.length - 1; i += 1) {
    const segStart = nextBounds[i]!;
    const segEnd = nextBounds[i + 1]!;
    const segHeight = segEnd - segStart;
    if (segHeight <= 0) continue;

    let covered = 0;
    for (const range of disabledRanges) {
      const overlap = Math.min(segEnd, range.yEnd) - Math.max(segStart, range.yStart);
      if (overlap > 0) {
        covered += overlap;
      }
    }

    if (covered * 2 > segHeight) {
      nextDisabled.add(i);
    }
  }

  return nextDisabled;
}
