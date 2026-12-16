import { describe, expect, it } from 'vitest';
import {
  buildContextMenuSpecs,
  CONTEXT_MENU_CAPTURE_ID,
  CONTEXT_MENU_HISTORY_PDF_PREFIX,
  CONTEXT_MENU_HISTORY_SLICES_PREFIX,
  CONTEXT_MENU_PASTE_HISTORY_PDF_ID,
  CONTEXT_MENU_PASTE_HISTORY_SLICES_ID,
  CONTEXT_MENU_PASTE_LATEST_PDF_ID,
  CONTEXT_MENU_PASTE_LATEST_SLICES_ID,
  CONTEXT_MENU_SEP_PASTE_HISTORY_ID,
  CONTEXT_MENU_SEP_PASTE_LATEST_ID,
  formatContextMenuTitle,
  formatShortTimestamp,
  parseContextMenuAction,
} from './context-menus';

describe('context-menus helpers', () => {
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

  it('parses capture, latest, and history menu actions safely', () => {
    expect(parseContextMenuAction(CONTEXT_MENU_CAPTURE_ID)).toEqual({ kind: 'capture' });
    expect(parseContextMenuAction(CONTEXT_MENU_PASTE_LATEST_SLICES_ID)).toEqual({
      kind: 'paste',
      mode: 'slices',
    });
    expect(parseContextMenuAction(CONTEXT_MENU_PASTE_LATEST_PDF_ID)).toEqual({
      kind: 'paste',
      mode: 'pdf',
    });
    expect(parseContextMenuAction(`${CONTEXT_MENU_HISTORY_SLICES_PREFIX}abc-123`)).toEqual({
      kind: 'paste',
      mode: 'slices',
      captureId: 'abc-123',
    });
    expect(parseContextMenuAction(`${CONTEXT_MENU_HISTORY_PDF_PREFIX}abc-123`)).toEqual({
      kind: 'paste',
      mode: 'pdf',
      captureId: 'abc-123',
    });
    expect(parseContextMenuAction(CONTEXT_MENU_HISTORY_SLICES_PREFIX)).toBeNull();
    expect(parseContextMenuAction(CONTEXT_MENU_HISTORY_PDF_PREFIX)).toBeNull();
    expect(parseContextMenuAction(CONTEXT_MENU_SEP_PASTE_LATEST_ID)).toBeNull();
    expect(parseContextMenuAction(42)).toBeNull();
  });

  it('builds grouped menu specs with separators and disabled paste entries when empty', () => {
    const specs = buildContextMenuSpecs([]);

    expect(specs.map((item) => item.id)).toEqual([
      CONTEXT_MENU_CAPTURE_ID,
      CONTEXT_MENU_SEP_PASTE_LATEST_ID,
      CONTEXT_MENU_PASTE_LATEST_SLICES_ID,
      CONTEXT_MENU_PASTE_LATEST_PDF_ID,
      CONTEXT_MENU_SEP_PASTE_HISTORY_ID,
      CONTEXT_MENU_PASTE_HISTORY_SLICES_ID,
      CONTEXT_MENU_PASTE_HISTORY_PDF_ID,
    ]);

    const separators = specs.filter((item) => item.type === 'separator');
    expect(separators).toHaveLength(2);
    for (const sep of separators) {
      expect(sep.contexts).toEqual(['editable', 'page']);
    }

    const pasteParents = specs.filter((item) => item.id !== CONTEXT_MENU_CAPTURE_ID && !item.type);
    expect(pasteParents.every((item) => item.enabled === false)).toBe(true);
    expect(specs[2]?.title).toBe('粘贴最近切片（暂无长图）');
    expect(specs[3]?.title).toBe('粘贴最近 PDF（暂无长图）');
    expect(specs[5]?.title).toBe('粘贴历史长图切片（暂无长图）');
    expect(specs[6]?.title).toBe('粘贴历史长图 PDF（暂无长图）');
  });

  it('builds enabled latest and history submenus for both slices and PDF', () => {
    const t1 = new Date(2026, 11, 16, 15, 30).getTime();
    const t2 = new Date(2026, 11, 15, 9, 5).getTime();
    const specs = buildContextMenuSpecs([
      { id: 'cap-1', title: '新款耳机详情页', capturedAt: t1 },
      { id: 'cap-2', title: '技术架构文档', capturedAt: t2 },
    ]);

    const latestSlices = specs.find((item) => item.id === CONTEXT_MENU_PASTE_LATEST_SLICES_ID);
    const latestPdf = specs.find((item) => item.id === CONTEXT_MENU_PASTE_LATEST_PDF_ID);
    expect(latestSlices?.enabled).toBe(true);
    expect(latestSlices?.title).toBe('粘贴最近切片 · 新款耳机详情页');
    expect(latestPdf?.enabled).toBe(true);
    expect(latestPdf?.title).toBe('粘贴最近 PDF · 新款耳机详情页');

    const sliceHistory = specs.filter(
      (item) => item.parentId === CONTEXT_MENU_PASTE_HISTORY_SLICES_ID,
    );
    const pdfHistory = specs.filter((item) => item.parentId === CONTEXT_MENU_PASTE_HISTORY_PDF_ID);
    expect(sliceHistory.map((item) => item.id)).toEqual([
      `${CONTEXT_MENU_HISTORY_SLICES_PREFIX}cap-1`,
      `${CONTEXT_MENU_HISTORY_SLICES_PREFIX}cap-2`,
    ]);
    expect(pdfHistory.map((item) => item.id)).toEqual([
      `${CONTEXT_MENU_HISTORY_PDF_PREFIX}cap-1`,
      `${CONTEXT_MENU_HISTORY_PDF_PREFIX}cap-2`,
    ]);
    expect(pdfHistory[0]?.title).toBe('1. 新款耳机详情页 · 12/16 15:30');
    expect(pdfHistory[1]?.title).toBe('2. 技术架构文档 · 12/15 09:05');
  });
});
