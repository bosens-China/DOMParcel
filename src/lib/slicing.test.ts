import { describe, expect, it } from 'vitest';
import {
  buildSliceSegments,
  clampCropBounds,
  computeAutoCutPoints,
  computeOutputDimensions,
  insertCutPoint,
  isSliceAiClear,
  moveCutPoint,
  resolveMaxEdge,
} from './slicing';

describe('slicing', () => {
  it('resolves presets with conservative 1568px default and clamped custom values', () => {
    expect(resolveMaxEdge('conservative', 1568)).toBe(1568);
    expect(resolveMaxEdge('chatgpt', 1568)).toBe(2048);
    expect(resolveMaxEdge('gemini', 1568)).toBe(3072);
    expect(resolveMaxEdge('original', 1568)).toBeNull();
    expect(resolveMaxEdge('custom', 100)).toBe(512);
    expect(resolveMaxEdge('custom', 1800)).toBe(1800);
    expect(resolveMaxEdge('custom', 99999)).toBe(8000);
  });

  it('auto-slices 1x long pages so every slice stays within maxEdge without downscaling', () => {
    const cuts = computeAutoCutPoints(1200, 0, 4500, 1568);
    expect(cuts).toEqual([1500, 3000]);

    const slices = buildSliceSegments(1200, 0, 4500, cuts, 1568);
    expect(slices).toHaveLength(3);
    for (const slice of slices) {
      expect(slice.outputWidth).toBe(1200);
      expect(slice.outputHeight).toBe(1500);
      expect(Math.max(slice.outputWidth, slice.outputHeight)).toBeLessThanOrEqual(1568);
    }
  });

  it('avoids over-slicing 2x Retina captures while guaranteeing output fits within 1568px', () => {
    const cuts = computeAutoCutPoints(2560, 0, 7680, 1568);
    expect(cuts).toEqual([2560, 5120]);

    const slices = buildSliceSegments(2560, 0, 7680, cuts, 1568);
    expect(slices).toHaveLength(3);
    for (const slice of slices) {
      expect(slice.outputWidth).toBe(1568);
      expect(slice.outputHeight).toBe(1568);
    }
  });

  it('returns zero cuts when original preset is active or image already fits', () => {
    expect(computeAutoCutPoints(1200, 0, 12000, null)).toEqual([]);
    expect(computeAutoCutPoints(1200, 0, 1400, 1568)).toEqual([]);
  });

  it('clamps dragged cut lines and crop bounds so slices never collapse or cross', () => {
    const movedUp = moveCutPoint([1000, 2000], 1, 900, 0, 3000, 100);
    expect(movedUp).toEqual([1000, 1100]);

    const inserted = insertCutPoint([1000], 500, 0, 2000, 100);
    expect(inserted).toEqual([500, 1000]);

    const crop = clampCropBounds(2000, 1980, 1990, 80);
    expect(crop.cropBottom - crop.cropTop).toBeGreaterThanOrEqual(80);
  });

  it('scales proportionally when a single region exceeds maxEdge', () => {
    expect(computeOutputDimensions(1200, 3136, 1568)).toEqual({
      outputWidth: 600,
      outputHeight: 1568,
      scaleRatio: 0.5,
    });
  });

  it('flags heavily downscaled merged slices as not AI-clear', () => {
    expect(isSliceAiClear({ outputWidth: 1200, outputHeight: 1500 }, 1200, 1568)).toBe(true);
    expect(isSliceAiClear({ outputWidth: 226, outputHeight: 1568 }, 1440, 1568)).toBe(false);
  });
});
