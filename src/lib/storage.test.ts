import { openDB } from 'idb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeContextMenuHistoryLimit,
  findLatestMultiCaptureBatch,
  resolveActiveMergedBatch,
  sortCapturesCanonically,
} from './capture-ordering';
import { MAX_PDF_MARGIN_PT, MAX_PDF_PAGE_WIDTH_PT, MIN_PDF_PAGE_WIDTH_PT } from './pdf-export';
import {
  buildBatchBottomTrimSlicePlan,
  buildBatchParamSlicePlan,
  clearAllCaptures,
  DEFAULT_PREFERENCES,
  listEditedCaptureIds,
  loadPinnedMergedBatchId,
  loadPreferences,
  loadSlicePlan,
  PINNED_MERGED_BATCH_STORAGE_KEY,
  PREFERENCES_STORAGE_KEY,
  pruneExpiredCaptures,
  removeSlicePlans,
  savePinnedMergedBatchId,
  savePreferences,
  saveSlicePlan,
  saveSlicePlans,
  SLICE_PLANS_STORAGE_KEY,
} from './storage';
import type { CaptureSlicePlan } from './types';

vi.mock('idb', () => ({ openDB: vi.fn() }));

function stubBrowserStorage(initial: Record<string, unknown> = {}) {
  const store: Record<string, unknown> = { ...initial };
  vi.stubGlobal('browser', {
    storage: {
      local: {
        get: vi.fn(async (key: string) => ({ [key]: store[key] })),
        set: vi.fn(async (patch: Record<string, unknown>) => {
          Object.assign(store, patch);
        }),
        remove: vi.fn(async (key: string) => {
          delete store[key];
        }),
      },
    },
  });
  return store;
}

afterEach(() => vi.unstubAllGlobals());

describe('storage slice plan & preferences compatibility', () => {
  it('reads legacy stored CaptureSlicePlan containing jpegQuality and strips it cleanly', async () => {
    stubBrowserStorage({
      [SLICE_PLANS_STORAGE_KEY]: {
        'cap-legacy': {
          captureId: 'cap-legacy',
          preset: 'chatgpt',
          customMaxEdge: 1568,
          cropTop: 100,
          cropBottom: 3000,
          cutPoints: [1500],
          disabledIndexes: [0],
          imageFormat: 'webp',
          jpegQuality: 0.88,
          updatedAt: 1_700_000_000_000,
        },
      },
    });

    const plan = await loadSlicePlan('cap-legacy');
    expect(plan).toEqual({
      captureId: 'cap-legacy',
      preset: 'chatgpt',
      customMaxEdge: 1568,
      cropTop: 100,
      cropBottom: 3000,
      cutPoints: [1500],
      disabledIndexes: [0],
      imageFormat: 'webp',
      updatedAt: 1_700_000_000_000,
    });
    expect('jpegQuality' in (plan ?? {})).toBe(false);
  });

  it('persists and clamps per-capture PDF width and margin without affecting preferences', async () => {
    const store = stubBrowserStorage();

    await saveSlicePlan({
      captureId: 'cap-1',
      preset: 'conservative',
      customMaxEdge: 1568,
      cropTop: 0,
      cropBottom: 4000,
      cutPoints: [2000],
      disabledIndexes: [],
      imageFormat: 'png',
      pdfPageWidthPt: 99_999,
      pdfMarginPt: 999,
      updatedAt: 1_700_000_000_001,
    });

    const loaded = await loadSlicePlan('cap-1');
    expect(loaded?.pdfPageWidthPt).toBe(MAX_PDF_PAGE_WIDTH_PT);
    expect(loaded?.pdfMarginPt).toBe(MAX_PDF_MARGIN_PT);
    expect(store[PREFERENCES_STORAGE_KEY]).toBeUndefined();

    const savedPrefs = await savePreferences({ pdfPageWidthPt: 10, pdfMarginPt: -5 });
    expect(savedPrefs.pdfPageWidthPt).toBe(MIN_PDF_PAGE_WIDTH_PT);
    expect(savedPrefs.pdfMarginPt).toBe(0);
    expect((await loadPreferences()).pdfPageWidthPt).toBe(MIN_PDF_PAGE_WIDTH_PT);
  });

  it.each([
    ['system', 'png', 511, 512, 199, 200, 121, 120],
    ['dark', 'jpeg', 8001, 8000, 4001, 4000, -1, 0],
    ['light', 'webp', 513.5, 514, 595.4, 595, 11.6, 12],
  ] as const)(
    'persists %s theme with %s and independently normalizes numeric options',
    async (
      theme,
      imageFormat,
      edge,
      expectedEdge,
      width,
      expectedWidth,
      margin,
      expectedMargin,
    ) => {
      stubBrowserStorage();
      await Promise.all([
        savePreferences({ theme }),
        savePreferences({ defaultPreset: 'custom', customMaxEdge: edge, imageFormat }),
        savePreferences({ pdfPageWidthPt: width, pdfMarginPt: margin }),
      ]);
      expect(await loadPreferences()).toMatchObject({
        theme,
        imageFormat,
        defaultPreset: 'custom',
        customMaxEdge: expectedEdge,
        pdfPageWidthPt: expectedWidth,
        pdfMarginPt: expectedMargin,
      });
    },
  );

  it('retains more than 20 slice plans without truncating and tracks edited IDs accurately', async () => {
    stubBrowserStorage();

    const plans: CaptureSlicePlan[] = Array.from({ length: 30 }, (_, i) => ({
      captureId: `cap-${i}`,
      preset: 'conservative',
      customMaxEdge: 1568,
      cropTop: 0,
      cropBottom: 2000,
      cutPoints: [1000],
      disabledIndexes: [],
      imageFormat: 'webp',
      updatedAt: 1_700_000_000_000 + i,
    }));

    await saveSlicePlans(plans);
    const edited = await listEditedCaptureIds();
    expect(edited.size).toBe(30);
    expect(edited.has('cap-0')).toBe(true);
    expect(edited.has('cap-29')).toBe(true);

    await removeSlicePlans(['cap-0', 'cap-1']);
    const afterRemove = await listEditedCaptureIds();
    expect(afterRemove.size).toBe(28);
    expect(afterRemove.has('cap-0')).toBe(false);
  });
});

describe('canonical batch-aware ordering & Option A latest batch detection', () => {
  it('orders batches/singles newest-first while always keeping same-batch items sorted by batchIndex asc', () => {
    const items = [
      { id: 'old-single', capturedAt: 500 },
      // 并发完成导致 batchIndex 1 比 0 先完成、2 比 0 早
      { id: 'b1-2', capturedAt: 1015, batchId: 'b1', batchIndex: 2, batchCreatedAt: 1000 },
      { id: 'b1-0', capturedAt: 1050, batchId: 'b1', batchIndex: 0, batchCreatedAt: 1000 },
      { id: 'b1-1', capturedAt: 1010, batchId: 'b1', batchIndex: 1, batchCreatedAt: 1000 },
      { id: 'new-single', capturedAt: 2000 },
    ];

    const ordered = sortCapturesCanonically(items);
    expect(ordered.map((x) => x.id)).toEqual(['new-single', 'b1-0', 'b1-1', 'b1-2', 'old-single']);
  });

  it('keeps the latest >=2 batch even after a newer single capture (Option A) and computes dynamic menu limits', () => {
    const batchOf6 = Array.from({ length: 6 }, (_, i) => ({
      id: `b1-${i}`,
      capturedAt: 1000 + (6 - i),
      batchId: 'b1',
      batchIndex: i,
      batchCreatedAt: 1000,
    }));
    const orderedWithNewerSingle = sortCapturesCanonically([
      { id: 'single-newest', capturedAt: 2000 },
      ...batchOf6,
      { id: 'single-old', capturedAt: 500 },
    ]);

    const latestBatch = findLatestMultiCaptureBatch(orderedWithNewerSingle);
    expect(latestBatch?.batchId).toBe('b1');
    expect(latestBatch?.items.map((x) => x.id)).toEqual([
      'b1-0',
      'b1-1',
      'b1-2',
      'b1-3',
      'b1-4',
      'b1-5',
    ]);
    // 1 条更新的单页 + 6 条批次记录 = 7
    expect(computeContextMenuHistoryLimit(orderedWithNewerSingle)).toBe(7);

    // 删至只剩 1 条时自动忽略，不再视为有效多页批次
    const depleted = orderedWithNewerSingle.filter(
      (x) => !x.id.startsWith('b1-') || x.id === 'b1-0',
    );
    expect(findLatestMultiCaptureBatch(depleted)).toBeNull();
    expect(computeContextMenuHistoryLimit(depleted)).toBe(5);
  });

  it('clamps dynamic context menu history limit between 5 and 25', () => {
    const makeBatch = (count: number) =>
      sortCapturesCanonically(
        Array.from({ length: count }, (_, i) => ({
          id: `b-${i}`,
          capturedAt: 1000 + i,
          batchId: 'batch-x',
          batchIndex: i,
          batchCreatedAt: 1000,
        })),
      );

    expect(computeContextMenuHistoryLimit(makeBatch(3))).toBe(5);
    expect(computeContextMenuHistoryLimit(makeBatch(10))).toBe(10);
    expect(computeContextMenuHistoryLimit(makeBatch(30))).toBe(25);
  });

  it('persists pinned merged batch id and resolves pinned vs latest fallback cleanly', async () => {
    const store = stubBrowserStorage();

    expect(await loadPinnedMergedBatchId()).toBeNull();
    expect(await savePinnedMergedBatchId('batch-old')).toBe('batch-old');
    expect(store[PINNED_MERGED_BATCH_STORAGE_KEY]).toBe('batch-old');
    expect(await loadPinnedMergedBatchId()).toBe('batch-old');

    const ordered = sortCapturesCanonically([
      { id: 'new-0', capturedAt: 2001, batchId: 'batch-new', batchIndex: 0, batchCreatedAt: 2000 },
      { id: 'new-1', capturedAt: 2002, batchId: 'batch-new', batchIndex: 1, batchCreatedAt: 2000 },
      { id: 'old-0', capturedAt: 1001, batchId: 'batch-old', batchIndex: 0, batchCreatedAt: 1000 },
      { id: 'old-1', capturedAt: 1002, batchId: 'batch-old', batchIndex: 1, batchCreatedAt: 1000 },
      { id: 'old-2', capturedAt: 1003, batchId: 'batch-old', batchIndex: 2, batchCreatedAt: 1000 },
    ]);

    const pinned = resolveActiveMergedBatch(ordered, 'batch-old');
    expect(pinned?.batchId).toBe('batch-old');
    expect(pinned?.isPinned).toBe(true);
    expect(pinned?.items.map((x) => x.id)).toEqual(['old-0', 'old-1', 'old-2']);

    // 固定批次被删到只剩 1 条时自动回退到最近一个有效多页批次
    const afterDelete = ordered.filter((x) => x.id !== 'old-1' && x.id !== 'old-2');
    const fallback = resolveActiveMergedBatch(afterDelete, 'batch-old');
    expect(fallback?.batchId).toBe('batch-new');
    expect(fallback?.isPinned).toBe(false);

    expect(await savePinnedMergedBatchId(null)).toBeNull();
    expect(store[PINNED_MERGED_BATCH_STORAGE_KEY]).toBeUndefined();
  });
});

describe('lossless batch slice plan builders', () => {
  it('applies batch params while preserving per-capture crop bounds and only recutting when preset/maxEdge changes', () => {
    const existing: CaptureSlicePlan = {
      captureId: 'cap-a',
      preset: 'conservative',
      customMaxEdge: 1568,
      cropTop: 120,
      cropBottom: 3800,
      cutPoints: [1600, 2900],
      disabledIndexes: [1],
      imageFormat: 'webp',
      updatedAt: 100,
    };

    // 仅修改图片格式与 PDF 页宽，清晰度未变 -> 保留已有手工切割线和跳过状态
    const samePreset = buildBatchParamSlicePlan(
      { id: 'cap-a', pixelWidth: 1200, pixelHeight: 4500 },
      existing,
      {
        preset: 'conservative',
        customMaxEdge: 1568,
        imageFormat: 'png',
        pdfPageWidthPt: 720,
        pdfMarginPt: 16,
      },
      DEFAULT_PREFERENCES,
      200,
    );
    expect(samePreset.cropTop).toBe(120);
    expect(samePreset.cropBottom).toBe(3800);
    expect(samePreset.cutPoints).toEqual([1600, 2900]);
    expect(samePreset.disabledIndexes).toEqual([1]);
    expect(samePreset.imageFormat).toBe('png');
    expect(samePreset.pdfPageWidthPt).toBe(720);

    // 切换清晰度档位 -> 保留裁剪范围，重新按新档位自动切分
    const changedPreset = buildBatchParamSlicePlan(
      { id: 'cap-a', pixelWidth: 1200, pixelHeight: 4500 },
      existing,
      {
        preset: 'original',
        customMaxEdge: 1568,
        imageFormat: 'jpeg',
      },
      DEFAULT_PREFERENCES,
      300,
    );
    expect(changedPreset.cropTop).toBe(120);
    expect(changedPreset.cropBottom).toBe(3800);
    expect(changedPreset.cutPoints).toEqual([]);
    expect(changedPreset.disabledIndexes).toEqual([]);
  });

  it('trims each capture using its own suggestedCropBottom and skips captures without one', () => {
    const skipped = buildBatchBottomTrimSlicePlan(
      { id: 'cap-no-hint', pixelWidth: 1200, pixelHeight: 4000 },
      undefined,
      DEFAULT_PREFERENCES,
      500,
    );
    expect(skipped).toBeNull();

    const trimmed = buildBatchBottomTrimSlicePlan(
      { id: 'cap-with-hint', pixelWidth: 1200, pixelHeight: 4500, suggestedCropBottom: 3000 },
      undefined,
      DEFAULT_PREFERENCES,
      500,
    );
    expect(trimmed).not.toBeNull();
    expect(trimmed?.cropTop).toBe(0);
    expect(trimmed?.cropBottom).toBe(3000);
    expect(trimmed?.cutPoints).toEqual([1500]);
  });
});

it('prunes only older captures and their edits, then clears the cache without resetting preferences', async () => {
  const store = stubBrowserStorage();
  const now = Date.now();
  const cutoff = now - 7 * 86_400_000;
  const remove = vi.fn();
  const clear = vi.fn();
  const openCursor = vi.fn(async () => ({
    value: { id: 'expired' },
    delete: remove,
    continue: async () => null,
  }));
  vi.stubGlobal('IDBKeyRange', { upperBound: (end: number, open: boolean) => ({ end, open }) });
  vi.mocked(openDB).mockResolvedValue({
    clear,
    transaction: () => ({ store: { index: () => ({ openCursor }) }, done: Promise.resolve() }),
  } as unknown as Awaited<ReturnType<typeof openDB>>);

  const prefs = await savePreferences({ theme: 'dark', defaultPreset: 'gemini' });
  await savePinnedMergedBatchId('pinned');
  await saveSlicePlans(
    ['expired', 'kept'].map((captureId) => ({
      captureId,
      preset: 'gemini',
      customMaxEdge: 1568,
      cropTop: 0,
      cropBottom: 500,
      cutPoints: [],
      disabledIndexes: [],
      imageFormat: 'png',
      updatedAt: now,
    })),
  );
  expect(await pruneExpiredCaptures(now)).toBe(1);
  expect(openCursor).toHaveBeenCalledWith({ end: cutoff, open: true });
  expect(remove).toHaveBeenCalledOnce();
  expect(await listEditedCaptureIds()).toEqual(new Set(['kept']));

  await clearAllCaptures();
  expect(clear).toHaveBeenCalledWith('captures');
  expect(store[SLICE_PLANS_STORAGE_KEY]).toBeUndefined();
  expect(await loadPinnedMergedBatchId()).toBeNull();
  expect(await loadPreferences()).toEqual(prefs);
});
