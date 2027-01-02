import { PDFDocument } from 'pdf-lib';

/**
 * PDF 1.7 默认用户单位单页上限为 14,400 pt（200 英寸），
 * 限制在此范围内可确保 Chrome、macOS 预览与多模态 AI 稳定解析。
 */
export const MAX_PDF_PAGE_DIMENSION_PT = 14400;
export const MIN_PDF_PAGE_WIDTH_PT = 200;
export const MAX_PDF_PAGE_WIDTH_PT = 4000;
export const DEFAULT_PDF_PAGE_WIDTH_PT = 595;
export const MIN_PDF_MARGIN_PT = 0;
export const MAX_PDF_MARGIN_PT = 120;
export const DEFAULT_PDF_MARGIN_PT = 0;

export function clampPdfPageWidthPt(value: number, fallback = DEFAULT_PDF_PAGE_WIDTH_PT): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(MAX_PDF_PAGE_WIDTH_PT, Math.max(MIN_PDF_PAGE_WIDTH_PT, Math.round(value)));
}

export function clampPdfMarginPt(value: number, fallback = DEFAULT_PDF_MARGIN_PT): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(MAX_PDF_MARGIN_PT, Math.max(MIN_PDF_MARGIN_PT, Math.round(value)));
}

export type PdfEmbedImageFormat = 'png' | 'jpeg';

export interface PdfImageInput {
  bytes: Uint8Array;
  format: PdfEmbedImageFormat;
  width: number;
  height: number;
}

export interface PdfBuildOptions {
  pageWidthPt?: number;
  marginPt?: number;
  title?: string;
}

export function computePdfPageLayout(
  imageWidth: number,
  imageHeight: number,
  pageWidthPt = DEFAULT_PDF_PAGE_WIDTH_PT,
  marginPt = DEFAULT_PDF_MARGIN_PT,
): {
  pageWidth: number;
  pageHeight: number;
  drawWidth: number;
  drawHeight: number;
  margin: number;
} {
  const safeMargin = clampPdfMarginPt(marginPt);
  const requestedPageWidth = Math.max(safeMargin * 2 + 100, clampPdfPageWidthPt(pageWidthPt));
  const contentWidth = requestedPageWidth - safeMargin * 2;
  const aspectRatio = Math.max(1, imageHeight) / Math.max(1, imageWidth);

  let drawWidth = contentWidth;
  let drawHeight = drawWidth * aspectRatio;
  let pageWidth = requestedPageWidth;
  let pageHeight = drawHeight + safeMargin * 2;

  if (pageHeight > MAX_PDF_PAGE_DIMENSION_PT) {
    const maxDrawHeight = MAX_PDF_PAGE_DIMENSION_PT - safeMargin * 2;
    const shrinkRatio = maxDrawHeight / drawHeight;
    drawHeight = maxDrawHeight;
    drawWidth = Math.max(1, drawWidth * shrinkRatio);
    pageWidth = Math.max(safeMargin * 2 + 1, drawWidth + safeMargin * 2);
    pageHeight = MAX_PDF_PAGE_DIMENSION_PT;
  }

  return {
    pageWidth: Number(pageWidth.toFixed(2)),
    pageHeight: Number(pageHeight.toFixed(2)),
    drawWidth: Number(drawWidth.toFixed(2)),
    drawHeight: Number(drawHeight.toFixed(2)),
    margin: safeMargin,
  };
}

/**
 * 逐张将已编码图片嵌入既有 PDFDocument，便于多页批次按条流式追加并及时释放上一条位图缓存。
 */
export async function appendImagesToPdfDocument(
  pdfDoc: PDFDocument,
  images: readonly PdfImageInput[],
  options: Pick<PdfBuildOptions, 'pageWidthPt' | 'marginPt'> = {},
): Promise<number> {
  const pageWidthPt = options.pageWidthPt ?? DEFAULT_PDF_PAGE_WIDTH_PT;
  const marginPt = options.marginPt ?? 0;

  for (const image of images) {
    const embedded =
      image.format === 'png'
        ? await pdfDoc.embedPng(image.bytes)
        : await pdfDoc.embedJpg(image.bytes);

    const layout = computePdfPageLayout(image.width, image.height, pageWidthPt, marginPt);
    const page = pdfDoc.addPage([layout.pageWidth, layout.pageHeight]);
    page.drawImage(embedded, {
      x: layout.margin,
      y: layout.margin,
      width: layout.drawWidth,
      height: layout.drawHeight,
    });
  }

  return images.length;
}

export async function buildMultiPagePdf(
  images: readonly PdfImageInput[],
  options: PdfBuildOptions = {},
): Promise<Uint8Array<ArrayBuffer>> {
  if (images.length === 0) {
    throw new Error('至少需要一张切片才能导出 PDF。');
  }

  const pdfDoc = await PDFDocument.create();
  if (options.title) {
    pdfDoc.setTitle(options.title);
  }
  pdfDoc.setCreator('DOMParcel');
  pdfDoc.setProducer('DOMParcel');

  await appendImagesToPdfDocument(pdfDoc, images, options);

  const saved = await pdfDoc.save();
  return new Uint8Array(saved);
}

export async function buildSinglePagePdf(
  image: PdfImageInput,
  options: PdfBuildOptions = {},
): Promise<Uint8Array<ArrayBuffer>> {
  return buildMultiPagePdf([image], options);
}
