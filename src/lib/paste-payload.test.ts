import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { exportBatchMergedPdf } from './batch-pdf-export';
import { buildPasteMergedBatchPdf } from './batch-pdf-paste';
import { assemblePastePdfBundle, resolvePastePlan } from './paste-payload';
import { DEFAULT_PREFERENCES } from './storage';
import type { CaptureRecord, CaptureSlicePlan } from './types';

// Minimal valid 1x1 opaque PNG pixel
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function samplePngBytes(): Uint8Array<ArrayBuffer> {
  const buf = Buffer.from(SAMPLE_PNG_BASE64, 'base64');
  const bytes = new Uint8Array(new ArrayBuffer(buf.length));
  bytes.set(buf);
  return bytes;
}

describe('resolvePastePlan', () => {
  const sampleCapture = {
    id: 'cap-1',
    pixelWidth: 1200,
    pixelHeight: 4500,
  };

  it('auto-slices with user preferences when no matching saved plan exists', () => {
    const plan = resolvePastePlan(sampleCapture, DEFAULT_PREFERENCES);
    expect(plan.maxEdge).toBe(1568);
    expect(plan.enabledSlices).toHaveLength(3);
    expect(plan.enabledSlices.map((s) => [s.yStart, s.yEnd])).toEqual([
      [0, 1500],
      [1500, 3000],
      [3000, 4500],
    ]);
  });

  it('ignores saved slice plans belonging to a different captureId', () => {
    const stalePlan: CaptureSlicePlan = {
      captureId: 'cap-old',
      preset: 'original',
      customMaxEdge: 1568,
      cropTop: 200,
      cropBottom: 1000,
      cutPoints: [],
      disabledIndexes: [],
      imageFormat: 'jpeg',
      updatedAt: Date.now(),
    };

    const plan = resolvePastePlan(sampleCapture, DEFAULT_PREFERENCES, stalePlan);
    expect(plan.maxEdge).toBe(1568);
    expect(plan.enabledSlices).toHaveLength(3);
    expect(plan.imageFormat).toBe('webp');
    expect(plan.pdfPageWidthPt).toBe(DEFAULT_PREFERENCES.pdfPageWidthPt);
    expect(plan.pdfMarginPt).toBe(DEFAULT_PREFERENCES.pdfMarginPt);
  });

  it('applies matching Workbench edits including crop, custom cuts, disabled slices, and per-capture PDF settings', () => {
    const savedPlan: CaptureSlicePlan = {
      captureId: 'cap-1',
      preset: 'chatgpt',
      customMaxEdge: 1568,
      cropTop: 200,
      cropBottom: 4000,
      cutPoints: [1400, 2800],
      disabledIndexes: [1],
      imageFormat: 'jpeg',
      pdfPageWidthPt: 800,
      pdfMarginPt: 24,
      updatedAt: Date.now(),
    };

    const plan = resolvePastePlan(sampleCapture, DEFAULT_PREFERENCES, savedPlan);
    expect(plan.maxEdge).toBe(2048);
    expect(plan.imageFormat).toBe('jpeg');
    expect(plan.pdfPageWidthPt).toBe(800);
    expect(plan.pdfMarginPt).toBe(24);
    expect(plan.enabledSlices).toHaveLength(2);
    expect(plan.enabledSlices.map((s) => [s.yStart, s.yEnd])).toEqual([
      [200, 1400],
      [2800, 4000],
    ]);
  });

  it('throws a clear error when every slice is disabled', () => {
    const allDisabled: CaptureSlicePlan = {
      captureId: 'cap-1',
      preset: 'original',
      customMaxEdge: 1568,
      cropTop: 0,
      cropBottom: 4500,
      cutPoints: [],
      disabledIndexes: [0],
      imageFormat: 'png',
      updatedAt: Date.now(),
    };

    expect(() => resolvePastePlan(sampleCapture, DEFAULT_PREFERENCES, allDisabled)).toThrow(
      '至少保留一张切片',
    );
  });

  it('supports original and custom presets cleanly', () => {
    const originalPlan = resolvePastePlan(sampleCapture, {
      ...DEFAULT_PREFERENCES,
      defaultPreset: 'original',
    });
    expect(originalPlan.maxEdge).toBeNull();
    expect(originalPlan.enabledSlices).toHaveLength(1);

    const customPlan = resolvePastePlan(sampleCapture, {
      ...DEFAULT_PREFERENCES,
      defaultPreset: 'custom',
      customMaxEdge: 1000,
    });
    expect(customPlan.maxEdge).toBe(1000);
    expect(customPlan.enabledSlices).toHaveLength(4);
  });
});

describe('assemblePastePdfBundle', () => {
  it('builds a single multi-page PDF paste file honoring user PDF preferences', async () => {
    const png = samplePngBytes();
    const bundle = await assemblePastePdfBundle(
      [
        { bytes: png, mimeType: 'image/png', width: 1200, height: 1568 },
        { bytes: png, mimeType: 'image/png', width: 1200, height: 1200 },
      ],
      '商品详情页 / 对比',
      { pdfPageWidthPt: 600, pdfMarginPt: 12 },
    );

    expect(bundle.sliceCount).toBe(2);
    expect(bundle.files).toHaveLength(1);
    expect(bundle.files[0]?.name).toMatch(/\.pdf$/);
    expect(bundle.files[0]?.mimeType).toBe('application/pdf');

    const loaded = await PDFDocument.load(bundle.files[0]!.bytes);
    expect(loaded.getPageCount()).toBe(2);
    expect(loaded.getTitle()).toBe('商品详情页 / 对比');
    expect(Math.round(loaded.getPage(0).getSize().width)).toBe(600);
  });

  it('rejects unsupported image MIME types when assembling a PDF bundle', async () => {
    const png = samplePngBytes();
    await expect(
      assemblePastePdfBundle(
        [{ bytes: png, mimeType: 'image/webp', width: 1200, height: 1200 }],
        '测试网页',
        { pdfPageWidthPt: 595, pdfMarginPt: 0 },
      ),
    ).rejects.toThrow('不支持嵌入 PDF 的图片格式');
  });
});

describe('buildPasteMergedBatchPdf', () => {
  function makeMockCapture(id: string, title: string, pixelHeight: number): CaptureRecord {
    return {
      id,
      url: `https://example.com/${id}`,
      title,
      capturedAt: 1_700_000_000_000,
      cssWidth: 1200,
      cssHeight: pixelHeight,
      scale: 1,
      pixelWidth: 1200,
      pixelHeight,
      tiles: [
        {
          index: 0,
          yOffset: 0,
          width: 1200,
          height: pixelHeight,
          blob: new Blob([samplePngBytes()], { type: 'image/png' }),
        },
      ],
      totalBytes: 68,
    };
  }

  it('merges surviving batch captures sequentially into one PDF honoring each saved slice plan', async () => {
    const captures = new Map<string, CaptureRecord>([
      ['c1', makeMockCapture('c1', '商品 A', 3000)],
      ['c2', makeMockCapture('c2', '商品 B（全跳过）', 1500)],
      ['c3', makeMockCapture('c3', '商品 C', 4500)],
    ]);
    const plans = new Map<string, CaptureSlicePlan>([
      [
        'c1',
        {
          captureId: 'c1',
          preset: 'original',
          customMaxEdge: 1568,
          cropTop: 0,
          cropBottom: 3000,
          cutPoints: [],
          disabledIndexes: [],
          imageFormat: 'webp',
          pdfPageWidthPt: 700,
          pdfMarginPt: 10,
          updatedAt: 1,
        },
      ],
      [
        'c2',
        {
          captureId: 'c2',
          preset: 'original',
          customMaxEdge: 1568,
          cropTop: 0,
          cropBottom: 1500,
          cutPoints: [],
          disabledIndexes: [0],
          imageFormat: 'webp',
          updatedAt: 2,
        },
      ],
    ]);

    const renderOrder: string[] = [];
    const png = samplePngBytes();

    const merged = await buildPasteMergedBatchPdf(['c1', 'c2', 'c3'], DEFAULT_PREFERENCES, {
      loadCapture: async (id) => captures.get(id),
      loadPlan: async (id) => plans.get(id),
      renderSlices: async (capture, plan) => {
        renderOrder.push(capture.id);
        return plan.enabledSlices.map((slice) => ({
          bytes: png,
          mimeType: 'image/png',
          width: slice.outputWidth,
          height: slice.outputHeight,
        }));
      },
    });

    expect(renderOrder).toEqual(['c1', 'c3']);
    expect(merged.captureCount).toBe(2);
    expect(merged.skippedEmptyCount).toBe(1);
    // c1 (original -> 1 page) + c3 (4500px @ 1568 -> 3 pages) = 4 pages
    expect(merged.pageCount).toBe(4);
    expect(merged.file.mimeType).toBe('application/pdf');
    expect(merged.file.name).toMatch(/\.pdf$/);

    const loaded = await PDFDocument.load(merged.file.bytes);
    expect(loaded.getPageCount()).toBe(4);
    expect(Math.round(loaded.getPage(0).getSize().width)).toBe(700);
    expect(Math.round(loaded.getPage(1).getSize().width)).toBe(DEFAULT_PREFERENCES.pdfPageWidthPt);
  });

  it('throws a clear error when every capture in the batch has all slices disabled', async () => {
    const capture = makeMockCapture('c1', '空页面', 1200);
    await expect(
      buildPasteMergedBatchPdf(['c1'], DEFAULT_PREFERENCES, {
        loadCapture: async () => capture,
        loadPlan: async () => ({
          captureId: 'c1',
          preset: 'original',
          customMaxEdge: 1568,
          cropTop: 0,
          cropBottom: 1200,
          cutPoints: [],
          disabledIndexes: [0],
          imageFormat: 'webp',
          updatedAt: 1,
        }),
        renderSlices: async () => [],
      }),
    ).rejects.toThrow('没有可合并的启用切片');
  });

  it('exports a merged batch PDF for Workbench download reusing shared sequential renderer', async () => {
    const png = samplePngBytes();
    const downloads: Array<{ filename: string; type: string; size: number }> = [];
    const captures = new Map<string, CaptureRecord>([
      ['c1', makeMockCapture('c1', '文档一', 1200)],
      ['c2', makeMockCapture('c2', '文档二', 1200)],
    ]);

    const result = await exportBatchMergedPdf('batch-export', {
      getBatchSummaries: async () => [
        {
          id: 'c1',
          url: 'https://example.com/c1',
          title: '文档一',
          capturedAt: 1,
          pixelWidth: 1200,
          pixelHeight: 1200,
          byteSize: 68,
          batchId: 'batch-export',
          batchIndex: 0,
        },
        {
          id: 'c2',
          url: 'https://example.com/c2',
          title: '文档二',
          capturedAt: 2,
          pixelWidth: 1200,
          pixelHeight: 1200,
          byteSize: 68,
          batchId: 'batch-export',
          batchIndex: 1,
        },
      ],
      loadPrefs: async () => DEFAULT_PREFERENCES,
      loadCapture: async (id) => captures.get(id),
      loadPlan: async () => undefined,
      renderSlices: async (_capture, plan) =>
        plan.enabledSlices.map((slice) => ({
          bytes: png,
          mimeType: 'image/png',
          width: slice.outputWidth,
          height: slice.outputHeight,
        })),
      download: (blob, filename) => {
        downloads.push({ filename, type: blob.type, size: blob.size });
      },
    });

    expect(result.captureCount).toBe(2);
    expect(result.pageCount).toBe(2);
    expect(result.byteSize).toBeGreaterThan(0);
    expect(downloads).toHaveLength(1);
    expect(downloads[0]?.type).toBe('application/pdf');
    expect(downloads[0]?.filename).toBe(result.filename);
  });
});
