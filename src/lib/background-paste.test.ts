import { describe, expect, it } from 'vitest';
import {
  formatBatchMergedPdfPasteToast,
  formatSinglePdfPasteToast,
  formatSingleSlicesPasteToast,
} from './background-paste';
import {
  buildContextMenuSpecs,
  CONTEXT_MENU_CAPTURE_ID,
  CONTEXT_MENU_HISTORY_PDF_PREFIX,
  CONTEXT_MENU_HISTORY_SLICES_PREFIX,
  CONTEXT_MENU_PASTE_BATCH_PDF_PREFIX,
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

  it('parses capture, latest, batch merged PDF, and history menu actions safely', () => {
    expect(parseContextMenuAction(CONTEXT_MENU_CAPTURE_ID)).toEqual({ kind: 'capture' });
    expect(parseContextMenuAction(CONTEXT_MENU_PASTE_LATEST_SLICES_ID)).toEqual({
      kind: 'paste',
      mode: 'slices',
    });
    expect(parseContextMenuAction(CONTEXT_MENU_PASTE_LATEST_PDF_ID)).toEqual({
      kind: 'paste',
      mode: 'pdf',
    });
    expect(parseContextMenuAction(`${CONTEXT_MENU_PASTE_BATCH_PDF_PREFIX}batch-9`)).toEqual({
      kind: 'paste-batch-pdf',
      batchId: 'batch-9',
    });
    expect(parseContextMenuAction(CONTEXT_MENU_PASTE_BATCH_PDF_PREFIX)).toBeNull();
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
    expect(specs[5]?.title).toBe('粘贴历史切片（暂无长图）');
    expect(specs[6]?.title).toBe('粘贴历史 PDF（暂无长图）');
  });

  it('builds enabled latest and symmetrical history submenus without batch item for singles only', () => {
    const t1 = new Date(2026, 11, 16, 15, 30).getTime();
    const t2 = new Date(2026, 11, 15, 9, 5).getTime();
    const specs = buildContextMenuSpecs([
      { id: 'cap-1', title: '新款耳机详情页', capturedAt: t1 },
      { id: 'cap-2', title: '技术架构文档', capturedAt: t2 },
    ]);

    expect(specs.some((item) => item.id?.startsWith(CONTEXT_MENU_PASTE_BATCH_PDF_PREFIX))).toBe(
      false,
    );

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

  it('exposes merged batch PDF menu entry when latest >=2 batch exists and hides it when <2', () => {
    const t = new Date(2026, 11, 16, 16, 0).getTime();
    const specs = buildContextMenuSpecs([
      { id: 'single-top', title: '单页截图', capturedAt: t + 1000 },
      {
        id: 'b-0',
        title: '商品 A',
        capturedAt: t,
        batchId: 'batch-1',
        batchIndex: 0,
        batchCreatedAt: t,
      },
      {
        id: 'b-1',
        title: '商品 B',
        capturedAt: t,
        batchId: 'batch-1',
        batchIndex: 1,
        batchCreatedAt: t,
      },
      {
        id: 'b-2',
        title: '商品 C',
        capturedAt: t,
        batchId: 'batch-1',
        batchIndex: 2,
        batchCreatedAt: t,
      },
    ]);

    const batchItem = specs.find(
      (item) => item.id === `${CONTEXT_MENU_PASTE_BATCH_PDF_PREFIX}batch-1`,
    );
    expect(batchItem).toBeDefined();
    expect(batchItem?.title).toBe('粘贴最近批次合并 PDF（3 个网页）');
    expect(batchItem?.enabled).toBe(true);

    // 删至只剩 1 条时自动隐藏合并 PDF 入口
    const specsAfterDelete = buildContextMenuSpecs([
      { id: 'single-top', title: '单页截图', capturedAt: t + 1000 },
      {
        id: 'b-0',
        title: '商品 A',
        capturedAt: t,
        batchId: 'batch-1',
        batchIndex: 0,
        batchCreatedAt: t,
      },
    ]);
    expect(
      specsAfterDelete.some((item) => item.id?.startsWith(CONTEXT_MENU_PASTE_BATCH_PDF_PREFIX)),
    ).toBe(false);

    // 手动固定某历史批次时，仅保留 1 个合并 PDF 菜单项并切换为「已选批次」文案
    const pinnedSpecs = buildContextMenuSpecs(
      [
        {
          id: 'b-0',
          title: '商品 A',
          capturedAt: t,
          batchId: 'batch-1',
          batchIndex: 0,
          batchCreatedAt: t,
        },
        {
          id: 'b-1',
          title: '商品 B',
          capturedAt: t,
          batchId: 'batch-1',
          batchIndex: 1,
          batchCreatedAt: t,
        },
      ],
      { batchId: 'batch-old', count: 4, isPinned: true },
    );
    const batchItems = pinnedSpecs.filter((item) =>
      item.id?.startsWith(CONTEXT_MENU_PASTE_BATCH_PDF_PREFIX),
    );
    expect(batchItems).toHaveLength(1);
    expect(batchItems[0]?.id).toBe(`${CONTEXT_MENU_PASTE_BATCH_PDF_PREFIX}batch-old`);
    expect(batchItems[0]?.title).toBe('粘贴已选批次合并 PDF（4 个网页）');
  });
});

describe('paste feedback', () => {
  it.each([
    [formatSingleSlicesPasteToast('Q&A  商品详情页', 4), '「Q&A 商品详情页」的 4 张切片'],
    [
      formatSinglePdfPasteToast('这是一段非常长的技术文章标题超过十六个字符啦', 6),
      '「这是一段非常长的技术文章标题超过…」的 PDF（6 页）',
    ],
    [formatBatchMergedPdfPasteToast(5, 14), '合并 PDF（5 个网页，共 14 页）'],
  ])('reports an attempt without claiming website acceptance for %s', (toast, subject) => {
    expect(toast).toEqual({
      tone: 'info',
      text: `已尝试粘贴${subject}，请在网页上确认结果。`,
    });
  });
});
