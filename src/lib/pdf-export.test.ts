import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  buildMultiPagePdf,
  buildSinglePagePdf,
  clampPdfMarginPt,
  clampPdfPageWidthPt,
  computePdfPageLayout,
  MAX_PDF_PAGE_DIMENSION_PT,
  MAX_PDF_PAGE_WIDTH_PT,
  MIN_PDF_PAGE_WIDTH_PT,
} from './pdf-export';

// Minimal valid 1x1 opaque PNG pixel
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function samplePngBytes(): Uint8Array {
  return Uint8Array.from(Buffer.from(SAMPLE_PNG_BASE64, 'base64'));
}

describe('pdf-export', () => {
  it('calculates proportional PDF page size and clamps ultra-tall pages safely', () => {
    const normal = computePdfPageLayout(1000, 1500, 600, 20);
    expect(normal.pageWidth).toBe(600);
    expect(normal.drawWidth).toBe(560);
    expect(normal.drawHeight).toBe(840);
    expect(normal.pageHeight).toBe(880);

    const ultraTall = computePdfPageLayout(1000, 40000, 600, 0);
    expect(ultraTall.pageHeight).toBe(MAX_PDF_PAGE_DIMENSION_PT);
    expect(ultraTall.pageWidth).toBeLessThan(600);
  });

  it('builds a valid multi-page PDF with one page per slice', async () => {
    const png = samplePngBytes();
    const pdfBytes = await buildMultiPagePdf(
      [
        { bytes: png, format: 'png', width: 1200, height: 1568 },
        { bytes: png, format: 'png', width: 1200, height: 1200 },
      ],
      { pageWidthPt: 600, marginPt: 0, title: '商品详情页' },
    );

    const loaded = await PDFDocument.load(pdfBytes);
    expect(loaded.getPageCount()).toBe(2);
    expect(loaded.getTitle()).toBe('商品详情页');

    const first = loaded.getPage(0).getSize();
    const second = loaded.getPage(1).getSize();
    expect(Math.round(first.width)).toBe(600);
    expect(Math.round(first.height)).toBe(784);
    expect(Math.round(second.width)).toBe(600);
    expect(Math.round(second.height)).toBe(600);
  });

  it.each([
    [200, 0, 200],
    [200, 50, 200],
    [200, 120, 340],
    [4000, 120, 4000],
  ])('keeps room for content at width %i and margin %i', async (width, margin, expectedWidth) => {
    const bytes = await buildSinglePagePdf(
      { bytes: samplePngBytes(), format: 'png', width: 100, height: 200 },
      { pageWidthPt: width, marginPt: margin },
    );
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPage(0).getSize()).toEqual({
      width: expectedWidth,
      height: 2 * (expectedWidth - 2 * margin) + 2 * margin,
    });
  });

  it('builds a valid custom single-page PDF', async () => {
    const png = samplePngBytes();
    const pdfBytes = await buildSinglePagePdf(
      { bytes: png, format: 'png', width: 1000, height: 5000 },
      { pageWidthPt: 500, marginPt: 10, title: '单页长图' },
    );

    const loaded = await PDFDocument.load(pdfBytes);
    expect(loaded.getPageCount()).toBe(1);
    const size = loaded.getPage(0).getSize();
    expect(Math.round(size.width)).toBe(500);
    expect(Math.round(size.height)).toBe(2420);
  });

  it('throws when trying to export an empty slice list', async () => {
    await expect(buildMultiPagePdf([])).rejects.toThrow();
  });

  it('clamps PDF width and margin consistently with storage bounds', () => {
    expect(clampPdfPageWidthPt(50)).toBe(MIN_PDF_PAGE_WIDTH_PT);
    expect(clampPdfPageWidthPt(99999)).toBe(MAX_PDF_PAGE_WIDTH_PT);
    expect(clampPdfPageWidthPt(Number.NaN, 595)).toBe(595);
    expect(clampPdfMarginPt(-10)).toBe(0);
    expect(clampPdfMarginPt(999)).toBe(120);
    expect(clampPdfMarginPt(Number.NaN, 12)).toBe(12);
    expect(computePdfPageLayout(1000, 1000, 99999, 0).pageWidth).toBe(MAX_PDF_PAGE_WIDTH_PT);
  });
});
