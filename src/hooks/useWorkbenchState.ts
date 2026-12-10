import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { WorkbenchLoadedData } from '@/hooks/useWorkbenchCapture';
import {
  buildSliceSegments,
  clampCropBounds,
  computeAutoCutPoints,
  insertCutPoint,
  moveCutPoint,
  normalizeCutPoints,
  resolveMaxEdge,
} from '@/lib/slicing';
import { DEFAULT_PREFERENCES, savePreferences } from '@/lib/storage';
import type { ImageExportFormat, SlicePresetId } from '@/lib/types';

export function useWorkbenchState(data: WorkbenchLoadedData | null, onResetCopied: () => void) {
  const [preset, setPreset] = useState<SlicePresetId>(DEFAULT_PREFERENCES.defaultPreset);
  const [customMaxEdge, setCustomMaxEdge] = useState(DEFAULT_PREFERENCES.customMaxEdge);
  const [imageFormat, setImageFormat] = useState<ImageExportFormat>(
    DEFAULT_PREFERENCES.imageFormat,
  );
  const [jpegQuality, setJpegQuality] = useState(DEFAULT_PREFERENCES.jpegQuality);
  const [pdfPageWidthPt, setPdfPageWidthPt] = useState(DEFAULT_PREFERENCES.pdfPageWidthPt);
  const [pdfMarginPt, setPdfMarginPt] = useState(DEFAULT_PREFERENCES.pdfMarginPt);

  const [cropTop, setCropTop] = useState(0);
  const [cropBottom, setCropBottom] = useState(0);
  const [cutPoints, setCutPoints] = useState<number[]>([]);
  const [disabledIndexes, setDisabledIndexes] = useState<Set<number>>(new Set());
  const [activeSliceIndex, setActiveSliceIndex] = useState<number | null>(0);

  useEffect(() => {
    if (!data) return;
    const { capture, preferences } = data;
    const maxEdge = resolveMaxEdge(preferences.defaultPreset, preferences.customMaxEdge);

    setPreset(preferences.defaultPreset);
    setCustomMaxEdge(preferences.customMaxEdge);
    setImageFormat(preferences.imageFormat);
    setJpegQuality(preferences.jpegQuality);
    setPdfPageWidthPt(preferences.pdfPageWidthPt);
    setPdfMarginPt(preferences.pdfMarginPt);

    setCropTop(0);
    setCropBottom(capture.pixelHeight);
    setCutPoints(computeAutoCutPoints(capture.pixelWidth, 0, capture.pixelHeight, maxEdge));
    setDisabledIndexes(new Set());
    onResetCopied();
    setActiveSliceIndex(0);
    document.title = `DOMParcel · ${capture.title}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const resolvedMaxEdge = resolveMaxEdge(preset, customMaxEdge);

  const slices = data
    ? buildSliceSegments(
        data.capture.pixelWidth,
        cropTop,
        cropBottom,
        cutPoints,
        resolvedMaxEdge,
        disabledIndexes,
      )
    : [];

  function changePreset(nextPreset: SlicePresetId) {
    setPreset(nextPreset);
    void savePreferences({ defaultPreset: nextPreset });
    if (!data) return;
    const nextMaxEdge = resolveMaxEdge(nextPreset, customMaxEdge);
    setCutPoints(computeAutoCutPoints(data.capture.pixelWidth, cropTop, cropBottom, nextMaxEdge));
    setDisabledIndexes(new Set());
    onResetCopied();
  }

  function changeCustomMaxEdge(nextValue: number) {
    setCustomMaxEdge(nextValue);
    void savePreferences({ customMaxEdge: nextValue });
    if (!data || preset !== 'custom') return;
    const nextMaxEdge = resolveMaxEdge('custom', nextValue);
    setCutPoints(computeAutoCutPoints(data.capture.pixelWidth, cropTop, cropBottom, nextMaxEdge));
    setDisabledIndexes(new Set());
    onResetCopied();
  }

  function changeCrop(nextTop: number, nextBottom: number) {
    if (!data) return;
    const clamped = clampCropBounds(data.capture.pixelHeight, nextTop, nextBottom);
    setCropTop(clamped.cropTop);
    setCropBottom(clamped.cropBottom);
    setCutPoints((prev) => normalizeCutPoints(prev, clamped.cropTop, clamped.cropBottom));
    onResetCopied();
  }

  function moveCut(cutIndex: number, nextY: number) {
    setCutPoints((prev) => moveCutPoint(prev, cutIndex, nextY, cropTop, cropBottom));
    onResetCopied();
  }

  function insertCut(targetY: number) {
    setCutPoints((prev) => insertCutPoint(prev, targetY, cropTop, cropBottom));
    setDisabledIndexes(new Set());
    onResetCopied();
    toast.success('已新增一条切割线');
  }

  function removeCut(cutIndex: number) {
    setCutPoints((prev) => prev.filter((_, idx) => idx !== cutIndex));
    setDisabledIndexes(new Set());
    onResetCopied();
  }

  function resetCuts() {
    if (!data) return;
    setCutPoints(
      computeAutoCutPoints(data.capture.pixelWidth, cropTop, cropBottom, resolvedMaxEdge),
    );
    setDisabledIndexes(new Set());
    onResetCopied();
    toast.success('已重新均匀切片');
  }

  function resetCrop() {
    if (!data) return;
    setCropTop(0);
    setCropBottom(data.capture.pixelHeight);
    setCutPoints(
      computeAutoCutPoints(data.capture.pixelWidth, 0, data.capture.pixelHeight, resolvedMaxEdge),
    );
    setDisabledIndexes(new Set());
    onResetCopied();
    toast.success('已还原首尾裁剪');
  }

  function toggleSliceEnabled(sliceIndex: number) {
    setDisabledIndexes((prev) => {
      const next = new Set(prev);
      if (next.has(sliceIndex)) {
        next.delete(sliceIndex);
      } else {
        next.add(sliceIndex);
      }
      return next;
    });
  }

  function changeImageFormat(format: ImageExportFormat) {
    setImageFormat(format);
    void savePreferences({ imageFormat: format });
  }

  function changePdfPageWidth(widthPt: number) {
    setPdfPageWidthPt(widthPt);
    void savePreferences({ pdfPageWidthPt: widthPt });
  }

  function changePdfMargin(marginPt: number) {
    setPdfMarginPt(marginPt);
    void savePreferences({ pdfMarginPt: marginPt });
  }

  return {
    preset,
    customMaxEdge,
    resolvedMaxEdge,
    imageFormat,
    jpegQuality,
    pdfPageWidthPt,
    pdfMarginPt,
    cropTop,
    cropBottom,
    cutPoints,
    slices,
    activeSliceIndex,
    setActiveSliceIndex,
    changePreset,
    changeCustomMaxEdge,
    changeCrop,
    moveCut,
    insertCut,
    removeCut,
    resetCuts,
    resetCrop,
    toggleSliceEnabled,
    changeImageFormat,
    changePdfPageWidth,
    changePdfMargin,
  };
}
