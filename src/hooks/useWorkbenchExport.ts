import { useState } from 'react';
import { toast } from 'sonner';
import type { WorkbenchLoadedData } from '@/hooks/useWorkbenchCapture';
import { buildMultiPagePdf, buildSinglePagePdf, type PdfImageInput } from '@/lib/pdf-export';
import { formatBytes, formatShortcut, sanitizeFilename } from '@/lib/platform';
import {
  copyPngToClipboard,
  downloadBlob,
  MAX_CANVAS_DIMENSION,
  renderRegion,
} from '@/lib/renderer';
import type { ImageExportFormat, SliceSegment } from '@/lib/types';
import { buildSlicesZip, type ZipFileEntry } from '@/lib/zip-export';

export type ExportTaskKind = 'idle' | 'zip' | 'pdf-multi' | 'pdf-single';

interface UseWorkbenchExportParams {
  data: WorkbenchLoadedData;
  slices: readonly SliceSegment[];
  cropTop: number;
  cropBottom: number;
  resolvedMaxEdge: number | null;
  imageFormat: ImageExportFormat;
  jpegQuality: number;
  pdfPageWidthPt: number;
  pdfMarginPt: number;
  revision: number;
}

const EMPTY_SET: ReadonlySet<number> = new Set();

export function useWorkbenchExport({
  data,
  slices,
  cropTop,
  cropBottom,
  resolvedMaxEdge,
  imageFormat,
  jpegQuality,
  pdfPageWidthPt,
  pdfMarginPt,
  revision,
}: UseWorkbenchExportParams) {
  const [copiedRecord, setCopiedRecord] = useState<{ revision: number; indexes: Set<number> }>({
    revision,
    indexes: new Set(),
  });
  const [busySliceIndex, setBusySliceIndex] = useState<number | null>(null);
  const [exportTask, setExportTask] = useState<ExportTaskKind>('idle');

  const copiedIndexes: ReadonlySet<number> =
    copiedRecord.revision === revision ? copiedRecord.indexes : EMPTY_SET;

  async function copySlice(slice: SliceSegment) {
    if (busySliceIndex !== null) return;
    setBusySliceIndex(slice.index);
    const toastId = toast.loading(`正在准备切片 #${slice.index + 1}...`);
    try {
      const rendered = await renderRegion(
        data.sourceImage,
        slice.yStart,
        slice.yEnd,
        resolvedMaxEdge,
        'png',
      );
      await copyPngToClipboard(rendered.blob);
      setCopiedRecord((prev) => {
        const next = prev.revision === revision ? new Set(prev.indexes) : new Set<number>();
        next.add(slice.index);
        return { revision, indexes: next };
      });
      toast.success(
        `切片 #${slice.index + 1} 已复制（${rendered.width}×${rendered.height}），到 AI 按 ${formatShortcut('V')} 粘贴`,
        { id: toastId },
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '复制到剪贴板失败。', { id: toastId });
    } finally {
      setBusySliceIndex(null);
    }
  }

  async function downloadSlice(slice: SliceSegment) {
    if (busySliceIndex !== null) return;
    setBusySliceIndex(slice.index);
    const toastId = toast.loading(`正在导出切片 #${slice.index + 1}...`);
    try {
      const rendered = await renderRegion(
        data.sourceImage,
        slice.yStart,
        slice.yEnd,
        resolvedMaxEdge,
        imageFormat,
        jpegQuality,
      );
      const base = sanitizeFilename(data.capture.title);
      const suffix = slices.length > 1 ? `-${String(slice.index + 1).padStart(2, '0')}` : '';
      const ext = imageFormat === 'png' ? 'png' : 'jpg';
      downloadBlob(rendered.blob, `${base}${suffix}.${ext}`);
      toast.success(`已下载切片 #${slice.index + 1}（${formatBytes(rendered.blob.size)}）`, {
        id: toastId,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '下载切片失败。', { id: toastId });
    } finally {
      setBusySliceIndex(null);
    }
  }

  async function exportSlicesZip() {
    if (exportTask !== 'idle') return;
    const enabled = slices.filter((slice) => slice.enabled);
    if (enabled.length === 0) {
      toast.error('请至少启用一张切片后再打包导出。');
      return;
    }

    setExportTask('zip');
    const toastId = toast.loading(`正在将 ${enabled.length} 张切片打包为 ZIP...`);
    try {
      const base = sanitizeFilename(data.capture.title);
      const ext = imageFormat === 'png' ? 'png' : 'jpg';
      const entries: ZipFileEntry[] = [];

      for (let i = 0; i < enabled.length; i += 1) {
        const slice = enabled[i]!;
        const rendered = await renderRegion(
          data.sourceImage,
          slice.yStart,
          slice.yEnd,
          resolvedMaxEdge,
          imageFormat,
          jpegQuality,
        );
        const indexLabel = String(i + 1).padStart(2, '0');
        entries.push({
          filename: `${base}-${indexLabel}.${ext}`,
          bytes: rendered.bytes,
        });
      }

      const zipBytes = buildSlicesZip(entries);
      const zipBlob = new Blob([zipBytes], { type: 'application/zip' });
      downloadBlob(zipBlob, `${base}-slices.zip`);
      toast.success(`已导出 ZIP 压缩包（${enabled.length} 张图 · ${formatBytes(zipBlob.size)}）`, {
        id: toastId,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '打包 ZIP 失败。', { id: toastId });
    } finally {
      setExportTask('idle');
    }
  }

  async function exportMultiPagePdf() {
    if (exportTask !== 'idle') return;
    const enabled = slices.filter((slice) => slice.enabled);
    if (enabled.length === 0) {
      toast.error('请至少启用一张切片后再导出 PDF。');
      return;
    }

    setExportTask('pdf-multi');
    const toastId = toast.loading(`正在按当前切割线生成 ${enabled.length} 页高清 PDF...`);
    try {
      const base = sanitizeFilename(data.capture.title);
      const pages: PdfImageInput[] = [];

      for (const slice of enabled) {
        const rendered = await renderRegion(
          data.sourceImage,
          slice.yStart,
          slice.yEnd,
          resolvedMaxEdge,
          'jpeg',
          jpegQuality,
        );
        pages.push({
          bytes: rendered.bytes,
          format: 'jpeg',
          width: rendered.width,
          height: rendered.height,
        });
      }

      const pdfBytes = await buildMultiPagePdf(pages, {
        pageWidthPt: pdfPageWidthPt,
        marginPt: pdfMarginPt,
        title: data.capture.title,
      });
      const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
      downloadBlob(pdfBlob, `${base}.pdf`);
      toast.success(`已导出高清多页 PDF（${pages.length} 页 · ${formatBytes(pdfBlob.size)}）`, {
        id: toastId,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '生成高清多页 PDF 失败。', { id: toastId });
    } finally {
      setExportTask('idle');
    }
  }

  async function exportSinglePagePdf() {
    if (exportTask !== 'idle') return;
    setExportTask('pdf-single');
    const toastId = toast.loading('正在生成自定义单页长 PDF...');
    try {
      const base = sanitizeFilename(data.capture.title);
      const rendered = await renderRegion(
        data.sourceImage,
        cropTop,
        cropBottom,
        null,
        'jpeg',
        jpegQuality,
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
      const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
      downloadBlob(pdfBlob, `${base}-single-page.pdf`);
      const extraHint = rendered.clampedByCanvasLimit
        ? `（原图超出 ${MAX_CANVAS_DIMENSION}px 画布上限，已自动等比微缩）`
        : '';
      toast.success(`已导出自定义单页 PDF（1 页 · ${formatBytes(pdfBlob.size)}）${extraHint}`, {
        id: toastId,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '生成单页 PDF 失败。', { id: toastId });
    } finally {
      setExportTask('idle');
    }
  }

  function downloadFullOriginal() {
    const base = sanitizeFilename(data.capture.title);
    downloadBlob(data.capture.imageBlob, `${base}-full.png`);
    toast.success(`已下载完整原长图（${formatBytes(data.capture.imageBlob.size)}）`);
  }

  return {
    copiedIndexes,
    busySliceIndex,
    exportTask,
    copySlice,
    downloadSlice,
    exportSlicesZip,
    exportMultiPagePdf,
    exportSinglePagePdf,
    downloadFullOriginal,
  };
}
