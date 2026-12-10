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
import { savePreferences } from '@/lib/storage';
import type { ImageExportFormat, SlicePresetId } from '@/lib/types';

export function useWorkbenchState(data: WorkbenchLoadedData) {
  const { capture, preferences } = data;

  const [preset, setPreset] = useState<SlicePresetId>(preferences.defaultPreset);
  const [customMaxEdge, setCustomMaxEdge] = useState(preferences.customMaxEdge);
  const [imageFormat, setImageFormat] = useState<ImageExportFormat>(preferences.imageFormat);
  const [pdfPageWidthPt, setPdfPageWidthPt] = useState(preferences.pdfPageWidthPt);
  const [pdfMarginPt, setPdfMarginPt] = useState(preferences.pdfMarginPt);

  const [cropTop, setCropTop] = useState(0);
  const [cropBottom, setCropBottom] = useState(capture.pixelHeight);
  const [cutPoints, setCutPoints] = useState<number[]>(() =>
    computeAutoCutPoints(
      capture.pixelWidth,
      0,
      capture.pixelHeight,
      resolveMaxEdge(preferences.defaultPreset, preferences.customMaxEdge),
    ),
  );
  const [disabledIndexes, setDisabledIndexes] = useState<Set<number>>(() => new Set());
  const [activeSliceIndex, setActiveSliceIndex] = useState<number | null>(0);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    document.title = `DOMParcel · ${capture.title}`;
  }, [capture.title]);

  const resolvedMaxEdge = resolveMaxEdge(preset, customMaxEdge);

  const slices = buildSliceSegments(
    capture.pixelWidth,
    cropTop,
    cropBottom,
    cutPoints,
    resolvedMaxEdge,
    disabledIndexes,
  );

  function persistPref(partial: Parameters<typeof savePreferences>[0]) {
    void savePreferences(partial).catch(() => {
      toast.error('保存本地偏好失败，请稍后重试');
    });
  }

  function bumpRevision() {
    setRevision((v) => v + 1);
  }

  function changePreset(nextPreset: SlicePresetId) {
    setPreset(nextPreset);
    persistPref({ defaultPreset: nextPreset });
    const nextMaxEdge = resolveMaxEdge(nextPreset, customMaxEdge);
    setCutPoints(computeAutoCutPoints(capture.pixelWidth, cropTop, cropBottom, nextMaxEdge));
    setDisabledIndexes(new Set());
    bumpRevision();
  }

  function changeCustomMaxEdge(nextValue: number) {
    setCustomMaxEdge(nextValue);
    persistPref({ customMaxEdge: nextValue });
    if (preset !== 'custom') return;
    const nextMaxEdge = resolveMaxEdge('custom', nextValue);
    setCutPoints(computeAutoCutPoints(capture.pixelWidth, cropTop, cropBottom, nextMaxEdge));
    setDisabledIndexes(new Set());
    bumpRevision();
  }

  function changeCrop(nextTop: number, nextBottom: number) {
    const clamped = clampCropBounds(capture.pixelHeight, nextTop, nextBottom);
    setCropTop(clamped.cropTop);
    setCropBottom(clamped.cropBottom);
    setCutPoints((prev) => normalizeCutPoints(prev, clamped.cropTop, clamped.cropBottom));
    bumpRevision();
  }

  function moveCut(cutIndex: number, nextY: number) {
    setCutPoints((prev) => moveCutPoint(prev, cutIndex, nextY, cropTop, cropBottom));
    bumpRevision();
  }

  function insertCut(targetY: number) {
    setCutPoints((prev) => insertCutPoint(prev, targetY, cropTop, cropBottom));
    setDisabledIndexes(new Set());
    bumpRevision();
    toast.success('已新增一条切割线');
  }

  function removeCut(cutIndex: number) {
    setCutPoints((prev) => prev.filter((_, idx) => idx !== cutIndex));
    setDisabledIndexes(new Set());
    bumpRevision();
  }

  function resetCuts() {
    setCutPoints(computeAutoCutPoints(capture.pixelWidth, cropTop, cropBottom, resolvedMaxEdge));
    setDisabledIndexes(new Set());
    bumpRevision();
    toast.success('已重新均匀切片');
  }

  function resetCrop() {
    setCropTop(0);
    setCropBottom(capture.pixelHeight);
    setCutPoints(computeAutoCutPoints(capture.pixelWidth, 0, capture.pixelHeight, resolvedMaxEdge));
    setDisabledIndexes(new Set());
    bumpRevision();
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
    persistPref({ imageFormat: format });
  }

  function changePdfPageWidth(widthPt: number) {
    setPdfPageWidthPt(widthPt);
    persistPref({ pdfPageWidthPt: widthPt });
  }

  function changePdfMargin(marginPt: number) {
    setPdfMarginPt(marginPt);
    persistPref({ pdfMarginPt: marginPt });
  }

  return {
    preset,
    customMaxEdge,
    resolvedMaxEdge,
    imageFormat,
    jpegQuality: preferences.jpegQuality,
    pdfPageWidthPt,
    pdfMarginPt,
    cropTop,
    cropBottom,
    cutPoints,
    slices,
    activeSliceIndex,
    revision,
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
