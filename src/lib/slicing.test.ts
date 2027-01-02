import { describe, expect, it } from 'vitest';
import {
  buildSliceSegments,
  clampCropBounds,
  computeAutoCutPoints,
  computeOutputDimensions,
  insertCutPoint,
  isSliceAiClear,
  moveCutPoint,
  remapDisabledIndexes,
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

  it.each([
    [3071, 3071],
    [3072, 3072],
    [3073, 3072],
    [3200, 3072],
  ])('caps both axes without upscaling a %i px source in the 3072 preset', (width, expected) => {
    const edge = resolveMaxEdge('gemini', 512);
    const cuts = computeAutoCutPoints(width, 0, 9000, edge);
    const slices = buildSliceSegments(width, 0, 9000, cuts, edge);
    expect(cuts).toEqual([3000, 6000]);
    for (const slice of slices) {
      expect(slice.outputWidth).toBe(expected);
      expect(slice.outputHeight).toBe(Math.round((3000 * expected) / width));
    }
    const [merged] = buildSliceSegments(width, 0, 9000, [], edge);
    expect(merged?.outputHeight).toBe(3072);
    expect(merged?.outputWidth).toBe(Math.round((width * 3072) / 9000));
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

  it('preserves disabled slice states across insertCut, removeCut, and crop edits', () => {
    // 初始 3 段：[0..1000](启用), [1000..2000](禁用), [2000..3000](启用)
    const initialDisabled = new Set([1]);

    // 在启用段 [0..1000] 内切一刀 -> 禁用段右移到索引 2
    const afterInsertEnabled = remapDisabledIndexes(
      0,
      3000,
      [1000, 2000],
      initialDisabled,
      0,
      3000,
      [500, 1000, 2000],
    );
    expect([...afterInsertEnabled]).toEqual([2]);

    // 在禁用段 [1000..2000] 内切一刀 -> 拆分后的两段均保持禁用
    const afterInsertDisabled = remapDisabledIndexes(
      0,
      3000,
      [1000, 2000],
      initialDisabled,
      0,
      3000,
      [1000, 1500, 2000],
    );
    expect([...afterInsertDisabled]).toEqual([1, 2]);

    // 删除两段都禁用之间的切割线 -> 合并段保持禁用
    const afterMergeBothDisabled = remapDisabledIndexes(
      0,
      3000,
      [1000, 1500, 2000],
      new Set([1, 2]),
      0,
      3000,
      [1000, 2000],
    );
    expect([...afterMergeBothDisabled]).toEqual([1]);

    // 合并一大块禁用 [1000..2200] 与一小块启用 [2200..2600] -> 禁用占比 > 50% 保持禁用
    const afterMergeMajorityDisabled = remapDisabledIndexes(
      0,
      2600,
      [1000, 2200],
      new Set([1]),
      0,
      2600,
      [1000],
    );
    expect([...afterMergeMajorityDisabled]).toEqual([1]);

    // 合并等高启用与禁用 -> 不超过 50%，默认恢复启用避免误隐内容
    const afterMergeTie = remapDisabledIndexes(
      0,
      3000,
      [1000, 2000],
      initialDisabled,
      0,
      3000,
      [2000],
    );
    expect([...afterMergeTie]).toEqual([]);

    // 顶部裁剪越过 1000（切线 1000 被裁剪丢弃），原禁用段 [1000..2000] 剩余 [1200..2000] 映射到新索引 0
    const afterCropTop = remapDisabledIndexes(
      0,
      3000,
      [1000, 2000],
      initialDisabled,
      1200,
      3000,
      [2000],
    );
    expect([...afterCropTop]).toEqual([0]);
  });
});
