import type { WorkbenchLoadedData } from '@/hooks/useWorkbenchCapture';
import { getImageFormatMeta, LOSSY_IMAGE_QUALITY } from '@/lib/image-format';
import { buildMultiPagePdf, buildSinglePagePdf, type PdfImageInput } from '@/lib/pdf-export';
import { sanitizeFilename } from '@/lib/platform';
import { downloadBlob, renderRanges, renderRegionsParallel } from '@/lib/renderer';
import type { ImageExportFormat, SliceSegment } from '@/lib/types';
import { buildSlicesZip, type ZipFileEntry } from '@/lib/zip-export';

export async function buildAndDownloadSlicesZip(
  data: WorkbenchLoadedData,
  enabledSlices: readonly SliceSegment[],
  resolvedMaxEdge: number | null,
  imageFormat: ImageExportFormat,
): Promise<Blob> {
  const { pixelWidth, pixelHeight } = data.capture;
  const base = sanitizeFilename(data.capture.title);
  const ext = getImageFormatMeta(imageFormat).extension;

  const renderedList = await renderRegionsParallel(
    data.tiles,
    pixelWidth,
    pixelHeight,
    enabledSlices.map((slice) => ({
      yStart: slice.yStart,
      yEnd: slice.yEnd,
      maxEdge: resolvedMaxEdge,
      format: imageFormat,
      jpegQuality: LOSSY_IMAGE_QUALITY,
    })),
  );

  const entries: ZipFileEntry[] = renderedList.map((rendered, i) => ({
    filename: `${base}-${String(i + 1).padStart(2, '0')}.${ext}`,
    bytes: rendered.bytes,
  }));

  const zipBytes = buildSlicesZip(entries);
  const zipBlob = new Blob([zipBytes], { type: 'application/zip' });
  downloadBlob(zipBlob, `${base}-slices.zip`);
  return zipBlob;
}

export async function buildAndDownloadMultiPagePdf(
  data: WorkbenchLoadedData,
  enabledSlices: readonly SliceSegment[],
  resolvedMaxEdge: number | null,
  pdfPageWidthPt: number,
  pdfMarginPt: number,
): Promise<{ blob: Blob; pageCount: number }> {
  const { pixelWidth, pixelHeight } = data.capture;
  const base = sanitizeFilename(data.capture.title);

  const renderedList = await renderRegionsParallel(
    data.tiles,
    pixelWidth,
    pixelHeight,
    enabledSlices.map((slice) => ({
      yStart: slice.yStart,
      yEnd: slice.yEnd,
      maxEdge: resolvedMaxEdge,
      format: 'jpeg',
      jpegQuality: LOSSY_IMAGE_QUALITY,
    })),
  );

  const pages: PdfImageInput[] = renderedList.map((rendered) => ({
    bytes: rendered.bytes,
    format: 'jpeg',
    width: rendered.width,
    height: rendered.height,
  }));

  const pdfBytes = await buildMultiPagePdf(pages, {
    pageWidthPt: pdfPageWidthPt,
    marginPt: pdfMarginPt,
    title: data.capture.title,
  });
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  downloadBlob(blob, `${base}.pdf`);
  return { blob, pageCount: pages.length };
}

export async function buildAndDownloadSinglePagePdf(
  data: WorkbenchLoadedData,
  enabledRanges: ReadonlyArray<{ yStart: number; yEnd: number }>,
  pdfPageWidthPt: number,
  pdfMarginPt: number,
): Promise<{ blob: Blob; clampedByCanvasLimit: boolean }> {
  const { pixelWidth, pixelHeight } = data.capture;
  const base = sanitizeFilename(data.capture.title);
  const rendered = await renderRanges(
    data.tiles,
    pixelWidth,
    pixelHeight,
    enabledRanges,
    null,
    'jpeg',
    LOSSY_IMAGE_QUALITY,
  );
  const pdfBytes = await buildSinglePagePdf(
    {
      bytes: rendered.bytes,
      format: 'jpeg',
      width: rendered.width,
      height: rendered.height,
    },
    {
      pageWidthPt: pdfPageWidthPt,
      marginPt: pdfMarginPt,
      title: data.capture.title,
    },
  );
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  downloadBlob(blob, `${base}-single-page.pdf`);
  return { blob, clampedByCanvasLimit: rendered.clampedByCanvasLimit };
}
