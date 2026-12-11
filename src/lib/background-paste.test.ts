import { describe, expect, it } from 'vitest';
import {
  CONTEXT_MENU_HISTORY_ITEM_PREFIX,
  formatContextMenuTitle,
  formatShortTimestamp,
  parseHistoryMenuCaptureId,
} from './background-paste';

describe('background-paste context menu helpers', () => {
  it('formats menu titles by collapsing whitespace, truncating, and escaping ampersands', () => {
    expect(formatContextMenuTitle('   ')).toBe('未命名网页');
    expect(formatContextMenuTitle('Q&A  详情页')).toBe('Q&&A 详情页');
    expect(formatContextMenuTitle('这是一段很长很长的商品详情页标题用来测试截断', 10)).toBe(
      '这是一段很长很长的商…',
    );
  });

  it('formats timestamps as compact MM/DD HH:mm labels', () => {
    const localDate = new Date(2026, 11, 11, 9, 5);
    expect(formatShortTimestamp(localDate.getTime())).toBe('12/11 09:05');
  });

  it('parses history menu item IDs safely', () => {
    expect(parseHistoryMenuCaptureId(`${CONTEXT_MENU_HISTORY_ITEM_PREFIX}abc-123`)).toBe('abc-123');
    expect(parseHistoryMenuCaptureId(CONTEXT_MENU_HISTORY_ITEM_PREFIX)).toBeNull();
    expect(parseHistoryMenuCaptureId('domparcel-paste-latest-slices')).toBeNull();
    expect(parseHistoryMenuCaptureId(42)).toBeNull();
  });
});
