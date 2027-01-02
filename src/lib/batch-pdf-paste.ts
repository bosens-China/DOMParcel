import { PDFDocument } from 'pdf-lib';
import { appendImagesToPdfDocument, type PdfImageInput } from './pdf-export';
import { sanitizeFilename } from './platform';
import {
  renderCaptureSlicesInServiceWorker,
  resolvePastePlan,
  type PasteFilePayload,
  type RenderedPasteSlice,
  type ResolvedPastePlan,
} from './paste-payload';
import { getCapture, loadSlicePlan } from './storage';
import type { CaptureRecord, CaptureSlicePlan, ImageExportFormat, UserPreferences } from './types';

export interface BuiltMergedBatchPdfBundle {
  file: PasteFilePayload;
  captureCount: number;
  pageCount: number;
  skippedEmptyCount: number;
}

export interface MergedBatchPdfDeps {
  loadCapture?: (id: string) => Promise<CaptureRecord | undefined>;
  loadPlan?: (id: string) => Promise<CaptureSlicePlan | undefined>;
  renderSlices?: (
    capture: CaptureRecord,
    plan: ResolvedPastePlan,
    format: ImageExportFormat,
  ) => Promise<RenderedPasteSlice[]>;
}

function toPdfImageInputs(renderedSlices: readonly RenderedPasteSlice[]): PdfImageInput[] {
  return renderedSlices.map((rendered) => {
    if (rendered.mimeType !== 'image/png' && rendered.mimeType !== 'image/jpeg') {
      throw new Error(`不支持嵌入 PDF 的图片格式：${rendered.mimeType}`);
    }
    return {
      bytes: rendered.bytes,
      format: rendered.mimeType === 'image/png' ? 'png' : 'jpeg',
      width: rendered.width,
      height: rendered.height,
    };
  });
}

/**
 * 按顺序逐条读取批次中每张有效长图及其最新切片方案，逐条在 Service Worker 渲染并直接嵌入同一个 PDFDocument，
 * 每条嵌入完成后即解除对源分块与临时位图缓冲的引用，避免多页合并触发内存峰值。
 */
export async function buildPasteMergedBatchPdf(
  orderedCaptureIds: readonly string[],
  preferences: UserPreferences,
  deps: MergedBatchPdfDeps = {},
): Promise<BuiltMergedBatchPdfBundle> {
  const loadCapture = deps.loadCapture ?? getCapture;
  const loadPlan = deps.loadPlan ?? loadSlicePlan;
  const renderSlices = deps.renderSlices ?? renderCaptureSlicesInServiceWorker;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setCreator('DOMParcel');
  pdfDoc.setProducer('DOMParcel');

  let captureCount = 0;
  let pageCount = 0;
  let skippedEmptyCount = 0;
  let firstTitle: string | null = null;

  for (const captureId of orderedCaptureIds) {
    const capture = await loadCapture(captureId);
    if (!capture) continue;

    const savedPlan = await loadPlan(capture.id);
    let plan: ResolvedPastePlan;
    try {
      plan = resolvePastePlan(capture, preferences, savedPlan);
    } catch {
      // 单条长图若在工作台被全部跳过切片，跳过该条继续合并其余网页
      skippedEmptyCount += 1;
      continue;
    }

    const renderedSlices = await renderSlices(capture, plan, 'jpeg');
    const pages = toPdfImageInputs(renderedSlices);
    if (pages.length === 0) {
      skippedEmptyCount += 1;
      continue;
    }

    await appendImagesToPdfDocument(pdfDoc, pages, {
      pageWidthPt: plan.pdfPageWidthPt,
      marginPt: plan.pdfMarginPt,
    });

    firstTitle ??= capture.title;
    captureCount += 1;
    pageCount += pages.length;
  }

  if (pageCount === 0 || captureCount === 0) {
    throw new Error('该批次当前没有可合并的启用切片，请在工作台中至少保留一张切片。');
  }

  const title = `DOMParcel 合并长图（${captureCount} 个网页）`;
  pdfDoc.setTitle(title);

  const saved = await pdfDoc.save();
  const bytes = new Uint8Array(saved);
  const baseName = sanitizeFilename(firstTitle ?? 'domparcel-batch', 'domparcel-batch');

  return {
    file: {
      name: `${baseName}-等${captureCount}个网页.pdf`,
      mimeType: 'application/pdf',
      bytes,
    },
    captureCount,
    pageCount,
    skippedEmptyCount,
  };
}
