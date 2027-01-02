import { buildPasteMergedBatchPdf, type MergedBatchPdfDeps } from '@/lib/batch-pdf-paste';
import { downloadBlob } from '@/lib/renderer';
import { getBatchCaptureSummaries, loadPreferences } from '@/lib/storage';
import type { CaptureSummary, UserPreferences } from '@/lib/types';

export interface ExportedBatchMergedPdf {
  filename: string;
  captureCount: number;
  pageCount: number;
  byteSize: number;
  skippedEmptyCount: number;
}

export interface ExportBatchMergedPdfDeps extends MergedBatchPdfDeps {
  getBatchSummaries?: (batchId: string) => Promise<CaptureSummary[]>;
  loadPrefs?: () => Promise<UserPreferences>;
  download?: (blob: Blob, filename: string) => void;
}

/**
 * 在工作台侧按 `batchIndex` 升序逐条渲染指定批次的最新切片方案、合并为单个多页 PDF 并触发下载。
 * 复用 `buildPasteMergedBatchPdf` 的逐条流式渲染与位图释放逻辑，零重复实现。
 */
export async function exportBatchMergedPdf(
  batchId: string,
  deps: ExportBatchMergedPdfDeps = {},
): Promise<ExportedBatchMergedPdf> {
  const getSummaries = deps.getBatchSummaries ?? getBatchCaptureSummaries;
  const loadPrefs = deps.loadPrefs ?? loadPreferences;
  const triggerDownload = deps.download ?? downloadBlob;

  const summaries = await getSummaries(batchId);
  if (summaries.length === 0) {
    throw new Error('该批次没有可导出的长图，可能已被删除或过期。');
  }

  const preferences = await loadPrefs();
  const merged = await buildPasteMergedBatchPdf(
    summaries.map((item) => item.id),
    preferences,
    deps,
  );

  const blob = new Blob([merged.file.bytes], { type: 'application/pdf' });
  triggerDownload(blob, merged.file.name);

  return {
    filename: merged.file.name,
    captureCount: merged.captureCount,
    pageCount: merged.pageCount,
    byteSize: blob.size,
    skippedEmptyCount: merged.skippedEmptyCount,
  };
}
