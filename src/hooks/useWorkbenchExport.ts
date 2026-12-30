import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { WorkbenchLoadedData } from '@/hooks/useWorkbenchCapture';
import { normalizeRanges, renderFullPng } from '@/lib/full-png-export';
import { getImageFormatMeta, LOSSY_IMAGE_QUALITY } from '@/lib/image-format';
import { buildMultiPagePdf, buildSinglePagePdf, type PdfImageInput } from '@/lib/pdf-export';
import { formatBytes, formatShortcut, sanitizeFilename } from '@/lib/platform';
import {
  copyPngToClipboard,
  downloadBlob,
  MAX_CANVAS_DIMENSION,
  renderRanges,
  renderRegion,
  renderRegionsParallel,
} from '@/lib/renderer';
import type { ImageExportFormat, SliceSegment } from '@/lib/types';
import { buildSlicesZip, type ZipFileEntry } from '@/lib/zip-export';

export type ExportTaskKind = 'idle' | 'zip' | 'pdf-multi' | 'pdf-single' | 'full-png' | 'copy-full';

const FULL_COPY_FEEDBACK_MS = 2200;

interface UseWorkbenchExportParams {
  data: WorkbenchLoadedData;
  slices: readonly SliceSegment[];
  cropTop: number;
  cropBottom: number;
  resolvedMaxEdge: number | null;
  imageFormat: ImageExportFormat;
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
  const [fullCopiedKey, setFullCopiedKey] = useState<string | null>(null);
  const fullCopiedTimerRef = useRef<number | null>(null);

  const { pixelWidth, pixelHeight } = data.capture;

  const copiedIndexes: ReadonlySet<number> =
    copiedRecord.revision === revision ? copiedRecord.indexes : EMPTY_SET;
  const enabledSlices = slices.filter((slice) => slice.enabled);
  const enabledRanges = normalizeRanges(
    enabledSlices.map((slice) => ({ yStart: slice.yStart, yEnd: slice.yEnd })),
    pixelHeight,
  );
  const rangesKey = enabledRanges.map((range) => `${range.yStart}-${range.yEnd}`).join(',');
  const currentFullCopyKey = `${data.capture.id}:${rangesKey}`;
  const isFullImageCopied = rangesKey.length > 0 && fullCopiedKey === currentFullCopyKey;

  useEffect(
    () => () => {
      if (fullCopiedTimerRef.current !== null) {
        window.clearTimeout(fullCopiedTimerRef.current);
        fullCopiedTimerRef.current = null;
      }
    },
    [],
  );

  async function copySlice(slice: SliceSegment) {
    if (busySliceIndex !== null || exportTask === 'copy-full') return;
    setBusySliceIndex(slice.index);
    const toastId = toast.loading(`正在准备切片 #${slice.index + 1}…`);
    try {
      const rendered = await renderRegion(
        data.tiles,
        pixelWidth,
        pixelHeight,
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
    const toastId = toast.loading(`正在导出切片 #${slice.index + 1}…`);
    try {
      const rendered = await renderRegion(
        data.tiles,
        pixelWidth,
        pixelHeight,
        slice.yStart,
        slice.yEnd,
        resolvedMaxEdge,
        imageFormat,
        LOSSY_IMAGE_QUALITY,
      );
      const base = sanitizeFilename(data.capture.title);
      const suffix = slices.length > 1 ? `-${String(slice.index + 1).padStart(2, '0')}` : '';
      const ext = getImageFormatMeta(imageFormat).extension;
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
    if (enabledSlices.length === 0) {
      toast.error('请至少启用一张切片后再打包导出。');
      return;
    }

    setExportTask('zip');
    const toastId = toast.loading(`正在生成并将 ${enabledSlices.length} 张切片打包为 ZIP…`);
    try {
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
      toast.success(
        `已导出 ZIP 压缩包（${enabledSlices.length} 张图 · ${formatBytes(zipBlob.size)}）`,
        { id: toastId },
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '打包 ZIP 失败。', { id: toastId });
    } finally {
      setExportTask('idle');
    }
  }

  async function exportMultiPagePdf() {
    if (exportTask !== 'idle') return;
    if (enabledSlices.length === 0) {
      toast.error('请至少启用一张切片后再导出 PDF。');
      return;
    }

    setExportTask('pdf-multi');
    const toastId = toast.loading(`正在生成 ${enabledSlices.length} 页高清 PDF…`);
    try {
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
    if (enabledSlices.length === 0 || enabledRanges.length === 0) {
      toast.error('请至少启用一张切片后再导出单页 PDF。');
      return;
    }

    setExportTask('pdf-single');
    const toastId = toast.loading('正在生成单页长图 PDF…');
    try {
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
      const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
      downloadBlob(pdfBlob, `${base}-single-page.pdf`);
      const extraHint = rendered.clampedByCanvasLimit
        ? `（原图超出 ${MAX_CANVAS_DIMENSION} px 画布上限，已自动等比微缩）`
        : '';
      toast.success(`已导出单页长图 PDF（1 页 · ${formatBytes(pdfBlob.size)}）${extraHint}`, {
        id: toastId,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '生成单页 PDF 失败。', { id: toastId });
    } finally {
      setExportTask('idle');
    }
  }

  async function copyFullImage() {
    if (exportTask !== 'idle' || busySliceIndex !== null) return;
    if (!navigator.clipboard?.write) {
      toast.error('当前浏览器环境不支持图片剪贴板写入。');
      return;
    }
    if (enabledSlices.length === 0 || enabledRanges.length === 0) {
      toast.error('请至少启用一张切片后再复制长图。');
      return;
    }

    const rangesSnapshot = enabledRanges;
    const copyKey = currentFullCopyKey;
    const copiedHeight = rangesSnapshot.reduce(
      (sum, range) => sum + (range.yEnd - range.yStart),
      0,
    );
    const hasSkippedSlices = enabledSlices.length < slices.length;
    const isCropped = Math.round(cropTop) > 0 || Math.round(cropBottom) < pixelHeight;
    const isEdited = isCropped || hasSkippedSlices;

    setExportTask('copy-full');
    const toastId = toast.loading(isEdited ? '正在准备拼接后的长图…' : '正在准备完整长图…');
    let renderError: unknown = null;
    try {
      // 在用户点击手势内同步触发剪贴板写入，并将 PNG 编码 Promise 交由 ClipboardItem 解析，
      // 避免超长图流式编码耗时导致浏览器用户激活态过期。
      let renderedBlob: Blob | null = null;
      const blobPromise = renderFullPng(data.tiles, { ranges: rangesSnapshot }).then(
        (blob) => {
          renderedBlob = blob;
          return blob;
        },
        (error: unknown) => {
          renderError = error;
          throw error;
        },
      );
      void blobPromise.catch(() => undefined);
      await copyPngToClipboard(blobPromise);
      const blob = renderedBlob ?? (await blobPromise);

      if (fullCopiedTimerRef.current !== null) {
        window.clearTimeout(fullCopiedTimerRef.current);
      }
      setFullCopiedKey(copyKey);
      fullCopiedTimerRef.current = window.setTimeout(() => {
        fullCopiedTimerRef.current = null;
        setFullCopiedKey(null);
      }, FULL_COPY_FEEDBACK_MS);

      toast.success(
        `${isEdited ? '拼接后的长图' : '完整长图'}已复制（${pixelWidth}×${copiedHeight} · ${formatBytes(blob.size)}），按 ${formatShortcut('V')} 即可粘贴`,
        { id: toastId },
      );
    } catch (err) {
      const cause = renderError ?? err;
      const message =
        cause instanceof DOMException && cause.name === 'NotAllowedError'
          ? '复制到剪贴板被拦截，请保持当前标签页处于前台后重试。'
          : cause instanceof Error
            ? cause.message
            : '复制长图失败。';
      toast.error(message, { id: toastId });
    } finally {
      setExportTask('idle');
    }
  }

  async function downloadFullOriginal() {
    if (exportTask !== 'idle') return;
    setExportTask('full-png');
    const toastId = toast.loading('正在生成完整原图 PNG…');
    try {
      const base = sanitizeFilename(data.capture.title);
      const blob = await renderFullPng(data.tiles);
      downloadBlob(blob, `${base}-full.png`);
      toast.success(`已下载完整原图（${formatBytes(blob.size)}）`, {
        id: toastId,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '生成完整原图失败。', { id: toastId });
    } finally {
      setExportTask('idle');
    }
  }

  return {
    copiedIndexes,
    busySliceIndex,
    exportTask,
    isFullImageCopied,
    copySlice,
    copyFullImage,
    downloadSlice,
    exportSlicesZip,
    exportMultiPagePdf,
    exportSinglePagePdf,
    downloadFullOriginal,
  };
}
