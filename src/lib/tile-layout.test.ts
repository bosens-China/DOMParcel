import { describe, expect, it } from 'vitest';
import {
  CAPTURE_TILE_MAX_PIXEL_HEIGHT,
  computeCaptureTileRects,
  MAX_CANVAS_DIMENSION,
  planTileMultiRangeDraws,
  planTileSliceDraws,
  resolveCaptureViewBoxHeight,
  runWithConcurrency,
  type TileGeometry,
} from './tile-layout';

describe('tile-layout', () => {
  it('splits viewBox into gapless integer CSS tile rects within physical height budget', () => {
    const rects = computeCaptureTileRects(1440, 5000, 2, CAPTURE_TILE_MAX_PIXEL_HEIGHT);
    // scale = 2, maxPixelHeight = 4096 => cssStep = 2048 => [0..2048, 2048..4096, 4096..5000]
    expect(rects).toEqual([
      { index: 0, x: 0, y: 0, width: 1440, height: 2048 },
      { index: 1, x: 0, y: 2048, width: 1440, height: 2048 },
      { index: 2, x: 0, y: 4096, width: 1440, height: 904 },
    ]);

    for (const rect of rects) {
      expect(rect.height * 2).toBeLessThanOrEqual(CAPTURE_TILE_MAX_PIXEL_HEIGHT);
    }
  });

  it('maps cross-tile slice regions with contiguous integer destination coordinates (zero seam)', () => {
    const tiles: TileGeometry[] = [
      { index: 0, yOffset: 0, width: 2560, height: 4096 },
      { index: 1, yOffset: 4096, width: 2560, height: 4096 },
      { index: 2, yOffset: 8192, width: 2560, height: 1808 },
    ];

    // 跨越 Tile 0、Tile 1、Tile 2 的区间，且触发等比缩放到 maxEdge=1568
    const plan = planTileSliceDraws(tiles, 2560, 10000, 3100, 8500, 1568);

    expect(plan.segments).toHaveLength(3);
    expect(plan.segments[0]?.destY).toBe(0);

    for (let i = 0; i < plan.segments.length; i += 1) {
      const seg = plan.segments[i]!;
      expect(Number.isInteger(seg.destY)).toBe(true);
      expect(Number.isInteger(seg.destHeight)).toBe(true);
      expect(seg.destHeight).toBeGreaterThan(0);
      if (i > 0) {
        const prev = plan.segments[i - 1]!;
        expect(seg.destY).toBe(prev.destY + prev.destHeight);
      }
    }

    const last = plan.segments[plan.segments.length - 1]!;
    expect(last.destY + last.destHeight).toBe(plan.outputHeight);
  });

  it('flags clampedByCanvasLimit when full unscaled export exceeds MAX_CANVAS_DIMENSION', () => {
    const tiles: TileGeometry[] = Array.from({ length: 5 }, (_, index) => ({
      index,
      yOffset: index * 4096,
      width: 2000,
      height: 4096,
    }));

    const plan = planTileSliceDraws(tiles, 2000, 20480, 0, 20480, null);
    expect(plan.clampedByCanvasLimit).toBe(true);
    expect(plan.outputHeight).toBe(MAX_CANVAS_DIMENSION);
  });

  it('executes tasks with bounded concurrency, preserves order, and short-circuits on failure', async () => {
    const delays = [40, 10, 30, 5, 20];
    let active = 0;
    let peakActive = 0;

    const output = await runWithConcurrency(delays, 2, async (ms, index) => {
      active += 1;
      peakActive = Math.max(peakActive, active);
      await new Promise((resolve) => setTimeout(resolve, ms));
      active -= 1;
      return `item-${index}`;
    });

    expect(peakActive).toBe(2);
    expect(output).toEqual(['item-0', 'item-1', 'item-2', 'item-3', 'item-4']);

    let startedCount = 0;
    let firstSettled = false;
    await expect(
      runWithConcurrency([1, 2, 3, 4, 5], 2, async (val) => {
        startedCount += 1;
        if (val === 2) {
          throw new Error('boom');
        }
        await new Promise((resolve) => setTimeout(resolve, 30));
        if (val === 1) {
          firstSettled = true;
        }
        return val;
      }),
    ).rejects.toThrow('boom');
    expect(firstSettled).toBe(true);
    expect(startedCount).toBeLessThan(5);
  });

  it('clamps inflated SnapDOM viewBox height to real live document scrollable height', () => {
    expect(resolveCaptureViewBoxHeight(172654, 87639, false)).toBe(87639);
    expect(resolveCaptureViewBoxHeight(172654, 87639, true)).toBe(172654);
  });

  it('plans seamless multi-range draws with deleted middle blocks and canvas clamping', () => {
    const tiles: TileGeometry[] = Array.from({ length: 5 }, (_, index) => ({
      index,
      yOffset: index * 4096,
      width: 2000,
      height: 4096,
    }));

    // 跳过中间 [4096, 8192]，保留 [0, 4096] 和 [8192, 20480]（总高 16384 > 16000）
    const plan = planTileMultiRangeDraws(
      tiles,
      2000,
      20480,
      [
        { yStart: 0, yEnd: 4096 },
        { yStart: 8192, yEnd: 16384 },
        { yStart: 16384, yEnd: 20480 },
      ],
      null,
    );
    expect(plan.sourceHeight).toBe(16384);
    expect(plan.clampedByCanvasLimit).toBe(true);
    expect(plan.outputHeight).toBe(MAX_CANVAS_DIMENSION);
    expect(plan.segments.map((s) => s.tileIndex)).toEqual([0, 2, 3, 4]);
    expect(plan.segments[0]?.destY).toBe(0);

    for (let i = 1; i < plan.segments.length; i += 1) {
      const prev = plan.segments[i - 1]!;
      const cur = plan.segments[i]!;
      expect(cur.destY).toBe(prev.destY + prev.destHeight);
    }
    const last = plan.segments.at(-1)!;
    expect(last.destY + last.destHeight).toBe(plan.outputHeight);

    expect(() => planTileMultiRangeDraws(tiles, 2000, 20480, [], null)).toThrow(
      '没有可导出的长图区域',
    );
  });
});
