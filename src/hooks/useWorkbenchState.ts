import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { WorkbenchLoadedData } from '@/hooks/useWorkbenchCapture';
import { useWorkbenchSlicePlanSync } from '@/hooks/useWorkbenchSlicePlanSync';
import { clampPdfMarginPt, clampPdfPageWidthPt } from '@/lib/pdf-export';
import {
  buildSliceSegments,
  clampCropBounds,
  computeAutoCutPoints,
  insertCutPoint,
  moveCutPoint,
  normalizeCutPoints,
  remapDisabledIndexes,
  resolveMaxEdge,
} from '@/lib/slicing';
import { PREFERENCES_STORAGE_KEY, savePreferences } from '@/lib/storage';
import type {
  CaptureSlicePlan,
  ImageExportFormat,
  SlicePresetId,
  UserPreferences,
} from '@/lib/types';

interface GlobalDefaultsSnapshot {
  defaultPreset: SlicePresetId;
  customMaxEdge: number;
  imageFormat: ImageExportFormat;
  pdfPageWidthPt: number;
  pdfMarginPt: number;
}

export interface UseWorkbenchStateOptions {
  onPlanSaved?: (captureId: string) => void;
}

export function useWorkbenchState(data: WorkbenchLoadedData, options?: UseWorkbenchStateOptions) {
  const { capture, preferences, savedPlan } = data;
  const matchedPlan = savedPlan && savedPlan.captureId === capture.id ? savedPlan : undefined;

  const initialPreset = matchedPlan?.preset ?? preferences.defaultPreset;
  const initialCustomMaxEdge = matchedPlan?.customMaxEdge ?? preferences.customMaxEdge;
  const initialBounds = matchedPlan
    ? clampCropBounds(capture.pixelHeight, matchedPlan.cropTop, matchedPlan.cropBottom)
    : { cropTop: 0, cropBottom: capture.pixelHeight };

  const [globalDefaults, setGlobalDefaults] = useState<GlobalDefaultsSnapshot>(() => ({
    defaultPreset: preferences.defaultPreset,
    customMaxEdge: preferences.customMaxEdge,
    imageFormat: preferences.imageFormat,
    pdfPageWidthPt: preferences.pdfPageWidthPt,
    pdfMarginPt: preferences.pdfMarginPt,
  }));

  const [preset, setPreset] = useState<SlicePresetId>(initialPreset);
  const [customMaxEdge, setCustomMaxEdge] = useState(initialCustomMaxEdge);
  const [imageFormat, setImageFormat] = useState<ImageExportFormat>(
    matchedPlan?.imageFormat ?? preferences.imageFormat,
  );
  const [pdfPageWidthPt, setPdfPageWidthPt] = useState(() =>
    clampPdfPageWidthPt(
      matchedPlan?.pdfPageWidthPt ?? preferences.pdfPageWidthPt,
      preferences.pdfPageWidthPt,
    ),
  );
  const [pdfMarginPt, setPdfMarginPt] = useState(() =>
    clampPdfMarginPt(matchedPlan?.pdfMarginPt ?? preferences.pdfMarginPt, preferences.pdfMarginPt),
  );

  const [cropTop, setCropTop] = useState(initialBounds.cropTop);
  const [cropBottom, setCropBottom] = useState(initialBounds.cropBottom);
  const [cutPoints, setCutPoints] = useState<number[]>(() =>
    matchedPlan
      ? normalizeCutPoints(matchedPlan.cutPoints, initialBounds.cropTop, initialBounds.cropBottom)
      : computeAutoCutPoints(
          capture.pixelWidth,
          initialBounds.cropTop,
          initialBounds.cropBottom,
          resolveMaxEdge(initialPreset, initialCustomMaxEdge),
        ),
  );
  const [disabledIndexes, setDisabledIndexes] = useState<Set<number>>(
    () => new Set(matchedPlan?.disabledIndexes ?? []),
  );
  const [activeSliceIndex, setActiveSliceIndex] = useState<number | null>(0);
  const [revision, setRevision] = useState(0);
  const [hasUserEditedPlan, setHasUserEditedPlan] = useState(false);

  useEffect(() => {
    document.title = `DOMParcel · ${capture.title}`;
  }, [capture.title]);

  useEffect(() => {
    const onStorageChange = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
      if (areaName !== 'local' || !(PREFERENCES_STORAGE_KEY in changes)) return;
      const next = changes[PREFERENCES_STORAGE_KEY]?.newValue as
        Partial<UserPreferences> | undefined;
      if (!next || typeof next !== 'object') return;
      setGlobalDefaults((prev) => ({
        defaultPreset: next.defaultPreset ?? prev.defaultPreset,
        customMaxEdge:
          typeof next.customMaxEdge === 'number' ? next.customMaxEdge : prev.customMaxEdge,
        imageFormat: next.imageFormat ?? prev.imageFormat,
        pdfPageWidthPt:
          typeof next.pdfPageWidthPt === 'number'
            ? clampPdfPageWidthPt(next.pdfPageWidthPt, prev.pdfPageWidthPt)
            : prev.pdfPageWidthPt,
        pdfMarginPt:
          typeof next.pdfMarginPt === 'number'
            ? clampPdfMarginPt(next.pdfMarginPt, prev.pdfMarginPt)
            : prev.pdfMarginPt,
      }));
    };

    browser.storage.onChanged.addListener(onStorageChange);
    return () => browser.storage.onChanged.removeListener(onStorageChange);
  }, []);

  const currentPlan = useMemo<CaptureSlicePlan>(
    () => ({
      captureId: capture.id,
      preset,
      customMaxEdge,
      cropTop,
      cropBottom,
      cutPoints,
      disabledIndexes: [...disabledIndexes],
      imageFormat,
      pdfPageWidthPt,
      pdfMarginPt,
      updatedAt: 0,
    }),
    [
      capture.id,
      preset,
      customMaxEdge,
      cropTop,
      cropBottom,
      cutPoints,
      disabledIndexes,
      imageFormat,
      pdfPageWidthPt,
      pdfMarginPt,
    ],
  );

  const { flushPendingPlan, discardPendingPlan } = useWorkbenchSlicePlanSync({
    captureId: capture.id,
    hasUserEditedPlan,
    plan: currentPlan,
    onPlanSaved: options?.onPlanSaved,
  });

  const resolvedMaxEdge = resolveMaxEdge(preset, customMaxEdge);

  const slices = buildSliceSegments(
    capture.pixelWidth,
    cropTop,
    cropBottom,
    cutPoints,
    resolvedMaxEdge,
    disabledIndexes,
  );

  const differsFromGlobalDefaults =
    preset !== globalDefaults.defaultPreset ||
    (preset === 'custom' && customMaxEdge !== globalDefaults.customMaxEdge) ||
    imageFormat !== globalDefaults.imageFormat ||
    pdfPageWidthPt !== globalDefaults.pdfPageWidthPt ||
    pdfMarginPt !== globalDefaults.pdfMarginPt;

  function bumpRevision() {
    setHasUserEditedPlan(true);
    setRevision((v) => v + 1);
  }

  function changePreset(nextPreset: SlicePresetId) {
    setPreset(nextPreset);
    const nextMaxEdge = resolveMaxEdge(nextPreset, customMaxEdge);
    setCutPoints(computeAutoCutPoints(capture.pixelWidth, cropTop, cropBottom, nextMaxEdge));
    setDisabledIndexes(new Set());
    bumpRevision();
  }

  function changeCustomMaxEdge(nextValue: number) {
    setCustomMaxEdge(nextValue);
    if (preset !== 'custom') {
      setHasUserEditedPlan(true);
      return;
    }
    const nextMaxEdge = resolveMaxEdge('custom', nextValue);
    setCutPoints(computeAutoCutPoints(capture.pixelWidth, cropTop, cropBottom, nextMaxEdge));
    setDisabledIndexes(new Set());
    bumpRevision();
  }

  function changeCrop(nextTop: number, nextBottom: number) {
    const clamped = clampCropBounds(capture.pixelHeight, nextTop, nextBottom);
    const nextCutPoints = normalizeCutPoints(cutPoints, clamped.cropTop, clamped.cropBottom);
    const nextDisabled = remapDisabledIndexes(
      cropTop,
      cropBottom,
      cutPoints,
      disabledIndexes,
      clamped.cropTop,
      clamped.cropBottom,
      nextCutPoints,
    );
    setCropTop(clamped.cropTop);
    setCropBottom(clamped.cropBottom);
    setCutPoints(nextCutPoints);
    setDisabledIndexes(nextDisabled);
    bumpRevision();
  }

  function moveCut(cutIndex: number, nextY: number) {
    setCutPoints((prev) => moveCutPoint(prev, cutIndex, nextY, cropTop, cropBottom));
    bumpRevision();
  }

  function insertCut(targetY: number) {
    const nextCutPoints = insertCutPoint(cutPoints, targetY, cropTop, cropBottom);
    if (nextCutPoints === cutPoints) {
      return;
    }
    const nextDisabled = remapDisabledIndexes(
      cropTop,
      cropBottom,
      cutPoints,
      disabledIndexes,
      cropTop,
      cropBottom,
      nextCutPoints,
    );
    setCutPoints(nextCutPoints);
    setDisabledIndexes(nextDisabled);
    bumpRevision();
    toast.success('已新增一条切割线');
  }

  function removeCut(cutIndex: number) {
    const nextCutPoints = cutPoints.filter((_, idx) => idx !== cutIndex);
    const nextDisabled = remapDisabledIndexes(
      cropTop,
      cropBottom,
      cutPoints,
      disabledIndexes,
      cropTop,
      cropBottom,
      nextCutPoints,
    );
    setCutPoints(nextCutPoints);
    setDisabledIndexes(nextDisabled);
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
    setHasUserEditedPlan(true);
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
    setHasUserEditedPlan(true);
    setImageFormat(format);
  }

  function changePdfPageWidth(widthPt: number) {
    setHasUserEditedPlan(true);
    setPdfPageWidthPt(clampPdfPageWidthPt(widthPt, pdfPageWidthPt));
  }

  function changePdfMargin(marginPt: number) {
    setHasUserEditedPlan(true);
    setPdfMarginPt(clampPdfMarginPt(marginPt, pdfMarginPt));
  }

  function syncFromSavedPlan(plan: CaptureSlicePlan) {
    if (plan.captureId !== capture.id) return;
    discardPendingPlan();
    const bounds = clampCropBounds(capture.pixelHeight, plan.cropTop, plan.cropBottom);
    setHasUserEditedPlan(false);
    setPreset(plan.preset);
    setCustomMaxEdge(plan.customMaxEdge);
    setImageFormat(plan.imageFormat);
    setPdfPageWidthPt(clampPdfPageWidthPt(plan.pdfPageWidthPt ?? pdfPageWidthPt, pdfPageWidthPt));
    setPdfMarginPt(clampPdfMarginPt(plan.pdfMarginPt ?? pdfMarginPt, pdfMarginPt));
    setCropTop(bounds.cropTop);
    setCropBottom(bounds.cropBottom);
    setCutPoints(normalizeCutPoints(plan.cutPoints, bounds.cropTop, bounds.cropBottom));
    setDisabledIndexes(new Set(plan.disabledIndexes));
    setRevision((v) => v + 1);
  }

  async function saveAsGlobalDefaults(): Promise<void> {
    try {
      const saved = await savePreferences({
        defaultPreset: preset,
        customMaxEdge,
        imageFormat,
        pdfPageWidthPt,
        pdfMarginPt,
      });
      setGlobalDefaults({
        defaultPreset: saved.defaultPreset,
        customMaxEdge: saved.customMaxEdge,
        imageFormat: saved.imageFormat,
        pdfPageWidthPt: saved.pdfPageWidthPt,
        pdfMarginPt: saved.pdfMarginPt,
      });
      toast.success('已将当前参数保存为全局默认');
    } catch {
      toast.error('保存全局默认设置失败，请稍后重试。');
    }
  }

  return {
    preset,
    customMaxEdge,
    resolvedMaxEdge,
    imageFormat,
    pdfPageWidthPt,
    pdfMarginPt,
    differsFromGlobalDefaults,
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
    saveAsGlobalDefaults,
    flushPendingPlan,
    discardPendingPlan,
    syncFromSavedPlan,
  };
}
