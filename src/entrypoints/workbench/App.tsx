import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  Scissors,
  ZoomIn,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { AboutDialog } from '@/components/AboutDialog';
import { CanvasStage } from '@/components/workbench/CanvasStage';
import { ExportMenu } from '@/components/workbench/ExportMenu';
import { SliceSidebar } from '@/components/workbench/SliceSidebar';
import { useWorkbenchCapture } from '@/hooks/useWorkbenchCapture';
import { useWorkbenchExport } from '@/hooks/useWorkbenchExport';
import { formatBytes, isEditableElement, matchesPrimaryShortcut } from '@/lib/platform';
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

export function App() {
  const { loading, error, data, reload } = useWorkbenchCapture();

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
  const [zoomPercent, setZoomPercent] = useState<number | 'fit'>('fit');
  const [aboutOpen, setAboutOpen] = useState(false);

  const resolvedMaxEdge = useMemo(
    () => resolveMaxEdge(preset, customMaxEdge),
    [preset, customMaxEdge],
  );

  const slices = useMemo(() => {
    if (!data) return [];
    return buildSliceSegments(
      data.capture.pixelWidth,
      cropTop,
      cropBottom,
      cutPoints,
      resolvedMaxEdge,
      disabledIndexes,
    );
  }, [data, cropTop, cropBottom, cutPoints, resolvedMaxEdge, disabledIndexes]);

  const exporter = useWorkbenchExport({
    data,
    slices,
    cropTop,
    cropBottom,
    resolvedMaxEdge,
    imageFormat,
    jpegQuality,
    pdfPageWidthPt,
    pdfMarginPt,
  });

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
    exporter.clearCopiedState();
    setActiveSliceIndex(0);
    document.title = `DOMParcel · ${capture.title}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Cross-platform shortcuts: Cmd (macOS) / Ctrl (Windows/Linux) + E (PDF), S (ZIP), C (Copy slice)
  useEffect(() => {
    if (!data) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableElement(event.target)) return;

      if (matchesPrimaryShortcut(event, 'e')) {
        event.preventDefault();
        void exporter.exportMultiPagePdf();
        return;
      }

      if (matchesPrimaryShortcut(event, 's')) {
        event.preventDefault();
        void exporter.exportSlicesZip();
        return;
      }

      if (matchesPrimaryShortcut(event, 'c')) {
        const selectionText = window.getSelection()?.toString() ?? '';
        if (selectionText.length > 0) return;
        const target =
          (activeSliceIndex !== null ? slices[activeSliceIndex] : undefined) ??
          slices.find((s) => s.enabled);
        if (target) {
          event.preventDefault();
          void exporter.copySlice(target);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [data, slices, activeSliceIndex, exporter]);

  function handleChangePreset(nextPreset: SlicePresetId) {
    setPreset(nextPreset);
    void savePreferences({ defaultPreset: nextPreset });
    if (!data) return;
    const nextMaxEdge = resolveMaxEdge(nextPreset, customMaxEdge);
    setCutPoints(computeAutoCutPoints(data.capture.pixelWidth, cropTop, cropBottom, nextMaxEdge));
    setDisabledIndexes(new Set());
    exporter.clearCopiedState();
  }

  function handleChangeCustomMaxEdge(nextValue: number) {
    setCustomMaxEdge(nextValue);
    void savePreferences({ customMaxEdge: nextValue });
    if (!data || preset !== 'custom') return;
    const nextMaxEdge = resolveMaxEdge('custom', nextValue);
    setCutPoints(computeAutoCutPoints(data.capture.pixelWidth, cropTop, cropBottom, nextMaxEdge));
    setDisabledIndexes(new Set());
    exporter.clearCopiedState();
  }

  function handleChangeCrop(nextTop: number, nextBottom: number) {
    if (!data) return;
    const clamped = clampCropBounds(data.capture.pixelHeight, nextTop, nextBottom);
    setCropTop(clamped.cropTop);
    setCropBottom(clamped.cropBottom);
    setCutPoints((prev) => normalizeCutPoints(prev, clamped.cropTop, clamped.cropBottom));
    exporter.clearCopiedState();
  }

  function handleMoveCut(cutIndex: number, nextY: number) {
    setCutPoints((prev) => moveCutPoint(prev, cutIndex, nextY, cropTop, cropBottom));
    exporter.clearCopiedState();
  }

  function handleInsertCut(targetY: number) {
    setCutPoints((prev) => insertCutPoint(prev, targetY, cropTop, cropBottom));
    setDisabledIndexes(new Set());
    exporter.clearCopiedState();
    toast.success('已新增一条切割线，可上下拖拽微调位置');
  }

  function handleRemoveCut(cutIndex: number) {
    setCutPoints((prev) => prev.filter((_, idx) => idx !== cutIndex));
    setDisabledIndexes(new Set());
    exporter.clearCopiedState();
  }

  function handleResetCuts() {
    if (!data) return;
    setCutPoints(
      computeAutoCutPoints(data.capture.pixelWidth, cropTop, cropBottom, resolvedMaxEdge),
    );
    setDisabledIndexes(new Set());
    exporter.clearCopiedState();
    toast.success('已按当前 AI 清晰度重新均匀切片');
  }

  function handleResetCrop() {
    if (!data) return;
    setCropTop(0);
    setCropBottom(data.capture.pixelHeight);
    setCutPoints(
      computeAutoCutPoints(data.capture.pixelWidth, 0, data.capture.pixelHeight, resolvedMaxEdge),
    );
    setDisabledIndexes(new Set());
    exporter.clearCopiedState();
    toast.success('已恢复完整页面裁剪范围');
  }

  function handleToggleSliceEnabled(sliceIndex: number) {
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

  if (loading) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 text-zinc-500">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
        <p className="text-sm font-medium">正在加载本地长截图...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-zinc-200 bg-white p-6 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <AlertCircle className="mx-auto mb-3 h-8 w-8 text-red-500" />
          <h1 className="mb-1.5 text-base font-semibold">无法打开截图工作台</h1>
          <p className="mb-4 text-sm text-zinc-500 dark:text-zinc-400">
            {error ?? '未找到可用截图。'}
          </p>
          <button
            type="button"
            onClick={reload}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            <RefreshCw className="h-4 w-4" />
            <span>重新加载</span>
          </button>
        </div>
      </div>
    );
  }

  const enabledSliceCount = slices.filter((slice) => slice.enabled).length;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden">
      <Toaster position="top-center" richColors closeButton />

      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-zinc-200 bg-white px-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Scissors className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-semibold">{data.capture.title}</h1>
              {data.capture.url && (
                <a
                  href={data.capture.url}
                  target="_blank"
                  rel="noreferrer"
                  title="打开原网页"
                  className="shrink-0 text-zinc-400 hover:text-indigo-500"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              HTML 直渲染整图 · {data.capture.pixelWidth} × {data.capture.pixelHeight} px ·{' '}
              {formatBytes(data.capture.imageBlob.size)}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <div className="flex h-9 items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-1 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            <ZoomIn className="ml-1 h-3.5 w-3.5 text-zinc-400" />
            {(['fit', 50, 75, 100] as const).map((level) => (
              <button
                key={String(level)}
                type="button"
                onClick={() => setZoomPercent(level)}
                className={
                  zoomPercent === level
                    ? 'h-7 cursor-pointer rounded-md bg-white px-2.5 font-semibold text-indigo-600 shadow-2xs dark:bg-zinc-800 dark:text-indigo-300'
                    : 'h-7 cursor-pointer rounded-md px-2.5 text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }
              >
                {level === 'fit' ? '适应宽度' : `${level}%`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium whitespace-nowrap text-zinc-700 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-600"
          >
            <Info className="h-3.5 w-3.5" />
            <span>关于</span>
          </button>

          <ExportMenu
            enabledSliceCount={enabledSliceCount}
            imageFormat={imageFormat}
            exportTask={exporter.exportTask}
            onExportMultiPagePdf={() => void exporter.exportMultiPagePdf()}
            onExportSinglePagePdf={() => void exporter.exportSinglePagePdf()}
            onExportSlicesZip={() => void exporter.exportSlicesZip()}
            onDownloadFullOriginal={exporter.downloadFullOriginal}
          />
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <main className="min-w-0 flex-1 overflow-auto bg-zinc-100 dark:bg-zinc-950">
          <CanvasStage
            capture={data.capture}
            imageUrl={data.imageUrl}
            cropTop={cropTop}
            cropBottom={cropBottom}
            cutPoints={cutPoints}
            slices={slices}
            zoomPercent={zoomPercent}
            activeSliceIndex={activeSliceIndex}
            onChangeCrop={handleChangeCrop}
            onMoveCut={handleMoveCut}
            onInsertCut={handleInsertCut}
            onRemoveCut={handleRemoveCut}
            onSelectSlice={setActiveSliceIndex}
          />
        </main>

        <SliceSidebar
          preset={preset}
          customMaxEdge={customMaxEdge}
          resolvedMaxEdge={resolvedMaxEdge}
          slices={slices}
          activeSliceIndex={activeSliceIndex}
          copiedIndexes={exporter.copiedIndexes}
          busySliceIndex={exporter.busySliceIndex}
          imageFormat={imageFormat}
          pdfPageWidthPt={pdfPageWidthPt}
          pdfMarginPt={pdfMarginPt}
          onChangePreset={handleChangePreset}
          onChangeCustomMaxEdge={handleChangeCustomMaxEdge}
          onResetCuts={handleResetCuts}
          onResetCrop={handleResetCrop}
          onSelectSlice={setActiveSliceIndex}
          onToggleSliceEnabled={handleToggleSliceEnabled}
          onCopySlice={(slice) => void exporter.copySlice(slice)}
          onDownloadSlice={(slice) => void exporter.downloadSlice(slice)}
          onChangeImageFormat={(format) => {
            setImageFormat(format);
            void savePreferences({ imageFormat: format });
          }}
          onChangePdfPageWidth={(widthPt) => {
            setPdfPageWidthPt(widthPt);
            void savePreferences({ pdfPageWidthPt: widthPt });
          }}
          onChangePdfMargin={(marginPt) => {
            setPdfMarginPt(marginPt);
            void savePreferences({ pdfMarginPt: marginPt });
          }}
        />
      </div>

      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
