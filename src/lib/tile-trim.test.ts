import { describe, expect, it } from 'vitest';
import { computeSuggestedCropBottom, findLastContentRowInRgba } from './tile-trim';

describe('tile-trim', () => {
  it('locates bottom-most content row and returns -1 for completely uniform solid background', () => {
    const width = 4;
    const height = 6;
    const bg: readonly [number, number, number, number] = [245, 247, 251, 255];
    const buffer = new Uint8Array(width * height * 4);

    for (let i = 0; i < width * height; i += 1) {
      buffer[i * 4] = bg[0];
      buffer[i * 4 + 1] = bg[1];
      buffer[i * 4 + 2] = bg[2];
      buffer[i * 4 + 3] = bg[3];
    }

    expect(findLastContentRowInRgba(buffer, width, height, bg)).toBe(-1);

    // 在第 2 行（0-indexed）放一个深色像素，第 3~5 行仍为纯背景
    const targetOffset = (2 * width + 1) * 4;
    buffer[targetOffset] = 40;
    buffer[targetOffset + 1] = 40;
    buffer[targetOffset + 2] = 40;

    expect(findLastContentRowInRgba(buffer, width, height, bg)).toBe(2);
  });

  it('locates a suggested crop boundary including bottom padding', () => {
    // 模拟京东详情页：前 21 块满内容，第 22 块（index=21）在 row 1622 结束页脚，后跟 20 块纯空白条带
    const tileHeights = Array.from({ length: 42 }, () => 4096);
    expect(computeSuggestedCropBottom(tileHeights, 21, 1622, 960, 48)).toBe(21 * 4096 + 1623 + 48);
  });

  it('preserves at least viewport height even when page content is very short or blank', () => {
    const tileHeights = [2000];
    expect(computeSuggestedCropBottom(tileHeights, 0, 120, 960, 48)).toBe(960);
  });

  it('does not suggest a crop when the trailing margin is already small', () => {
    const tileHeights = [4096, 1800];
    expect(computeSuggestedCropBottom(tileHeights, 1, 1720, 960, 48)).toBeUndefined();
  });
});
