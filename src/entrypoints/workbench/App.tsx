import { useState } from 'react';
import { useEventListener } from 'ahooks';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Info,
  LayoutGrid,
  Loader2,
  Moon,
  RefreshCw,
  Scissors,
  Settings,
  Sun,
  X,
  ZoomIn,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ActionTooltip } from '@/components/ui/tooltip';
import { CanvasStage } from '@/components/workbench/CanvasStage';
import { ExportMenu } from '@/components/workbench/ExportMenu';
import { SliceConfigPanel } from '@/components/workbench/SliceConfigPanel';
import { SlicePreviewGrid } from '@/components/workbench/SlicePreviewGrid';
import { useTheme } from '@/hooks/useTheme';
import { useWorkbenchCapture, type WorkbenchLoadedData } from '@/hooks/useWorkbenchCapture';
import { useWorkbenchExport } from '@/hooks/useWorkbenchExport';
import { useWorkbenchState } from '@/hooks/useWorkbenchState';
import { isSafeHttpUrl } from '@/lib/html-capture-utils';
import { formatBytes, isEditableElement, matchesPrimaryShortcut } from '@/lib/platform';
import { MIN_SLICE_HEIGHT_PX } from '@/lib/slicing';
import type { RuntimeResponse, SettingsTabId } from '@/lib/types';

type WorkbenchTab = 'canvas' | 'slices';

interface WorkbenchEditorProps {
  data: WorkbenchLoadedData;
  resolvedTheme: 'light' | 'dark';
  onToggleTheme: () => void;
}

function WorkbenchEditor({ data, resolvedTheme, onToggleTheme }: WorkbenchEditorProps) {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('canvas');
  const [zoomPercent, setZoomPercent] = useState<number | 'fit'>('fit');
  const [warningsDismissed, setWarningsDismissed] = useState(false);

  const state = useWorkbenchState(data);
  const { suggestedCropBottom } = data.capture;

  const exporter = useWorkbenchExport({
    data,
    slices: state.slices,
    cropTop: state.cropTop,
    cropBottom: state.cropBottom,
    resolvedMaxEdge: state.resolvedMaxEdge,
    imageFormat: state.imageFormat,
    jpegQuality: state.jpegQuality,
    pdfPageWidthPt: state.pdfPageWidthPt,
    pdfMarginPt: state.pdfMarginPt,
    revision: state.revision,
  });

  useEventListener('keydown', (event: KeyboardEvent) => {
    if (event.repeat || isEditableElement(event.target)) return;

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
        (state.activeSliceIndex !== null ? state.slices[state.activeSliceIndex] : undefined) ??
        state.slices.find((s) => s.enabled);
      if (target) {
        event.preventDefault();
        void exporter.copySlice(target);
      }
    }
  });

  function openSettings(tab: SettingsTabId) {
    void browser.runtime
      .sendMessage({ type: 'OPEN_SETTINGS', tab })
      .then((res: RuntimeResponse | undefined) => {
        if (res && !res.ok) {
          toast.error(res.error);
        }
      })
      .catch(() => {
        toast.error('无法打开设置页，请重试');
      });
  }

  const enabledSliceCount = state.slices.filter((slice) => slice.enabled).length;
  const isCropped =
    Math.round(state.cropTop) > 0 || Math.round(state.cropBottom) < data.capture.pixelHeight;
  const isCopyingFullImage = exporter.exportTask === 'copy-full';
  const warnings = data.capture.warnings ?? [];
  const showWarnings = !warningsDismissed && warnings.length > 0;
  const safeOriginalUrl = isSafeHttpUrl(data.capture.url) ? data.capture.url : null;

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => setActiveTab(value as WorkbenchTab)}
      className="flex h-screen w-screen flex-col overflow-hidden"
    >
      <Toaster position="top-center" theme={resolvedTheme} richColors closeButton />

      <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Scissors className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate text-sm font-semibold">{data.capture.title}</h1>
              {safeOriginalUrl && (
                <ActionTooltip label="打开原网页">
                  <Button variant="ghost" size="icon-sm" asChild>
                    <a
                      href={safeOriginalUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="打开原网页"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                </ActionTooltip>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {data.capture.pixelWidth} × {data.capture.pixelHeight} px ·{' '}
              {formatBytes(data.capture.totalBytes)}
            </p>
          </div>
        </div>

        <TabsList>
          <TabsTrigger value="canvas">
            <Scissors className="h-3.5 w-3.5" />
            <span>整图切割</span>
          </TabsTrigger>
          <TabsTrigger value="slices">
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>切片预览 ({enabledSliceCount})</span>
          </TabsTrigger>
        </TabsList>

        <div className="flex shrink-0 items-center gap-1.5">
          {activeTab === 'canvas' && (
            <div className="mr-1 flex h-8 items-center gap-0.5 rounded-lg border border-border bg-muted/60 p-0.5">
              <ZoomIn className="mx-1 h-3.5 w-3.5 text-muted-foreground" />
              {(['fit', 50, 75, 100] as const).map((level) => (
                <Button
                  key={String(level)}
                  variant={zoomPercent === level ? 'secondary' : 'ghost'}
                  size="xs"
                  onClick={() => setZoomPercent(level)}
                  className="h-6.5 px-2 text-[11px]"
                >
                  {level === 'fit' ? '适应' : `${level}%`}
                </Button>
              ))}
            </div>
          )}

          <ActionTooltip label={resolvedTheme === 'dark' ? '切换浅色模式' : '切换深色模式'}>
            <Button variant="ghost" size="icon" aria-label="切换主题" onClick={onToggleTheme}>
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>
          </ActionTooltip>

          <ActionTooltip label="偏好设置">
            <Button
              variant="ghost"
              size="icon"
              aria-label="偏好设置"
              onClick={() => openSettings('general')}
            >
              <Settings className="h-4 w-4" />
            </Button>
          </ActionTooltip>

          <ActionTooltip label="关于 DOMParcel">
            <Button
              variant="ghost"
              size="icon"
              aria-label="关于 DOMParcel"
              onClick={() => openSettings('about')}
            >
              <Info className="h-4 w-4" />
            </Button>
          </ActionTooltip>

          <ActionTooltip
            label={
              isCropped
                ? '复制裁剪后的完整长图到剪贴板（未切分）'
                : '复制完整长图到剪贴板（未切分）'
            }
          >
            <Button
              variant="outline"
              size="sm"
              disabled={exporter.exportTask !== 'idle' || exporter.busySliceIndex !== null}
              onClick={() => void exporter.copyFullImage()}
            >
              {isCopyingFullImage ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : exporter.isFullImageCopied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>
                {isCopyingFullImage
                  ? '复制中...'
                  : exporter.isFullImageCopied
                    ? '已复制'
                    : '复制长图'}
              </span>
            </Button>
          </ActionTooltip>

          <ExportMenu
            enabledSliceCount={enabledSliceCount}
            imageFormat={state.imageFormat}
            exportTask={exporter.exportTask}
            onExportMultiPagePdf={() => void exporter.exportMultiPagePdf()}
            onExportSinglePagePdf={() => void exporter.exportSinglePagePdf()}
            onExportSlicesZip={() => void exporter.exportSlicesZip()}
            onDownloadFullOriginal={() => void exporter.downloadFullOriginal()}
          />
        </div>
      </header>

      {showWarnings && (
        <div className="flex items-start justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div className="space-y-0.5">
              {warnings.map((text, idx) => (
                <p key={idx}>{text}</p>
              ))}
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="关闭提示"
            onClick={() => setWarningsDismissed(true)}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="min-w-0 flex-1 overflow-auto bg-background">
          <TabsContent value="canvas" className="min-h-full">
            <CanvasStage
              capture={data.capture}
              tiles={data.tiles}
              cropTop={state.cropTop}
              cropBottom={state.cropBottom}
              cutPoints={state.cutPoints}
              slices={state.slices}
              zoomPercent={zoomPercent}
              activeSliceIndex={state.activeSliceIndex}
              onChangeCrop={state.changeCrop}
              onMoveCut={state.moveCut}
              onInsertCut={state.insertCut}
              onRemoveCut={state.removeCut}
              onSelectSlice={state.setActiveSliceIndex}
            />
          </TabsContent>

          <TabsContent value="slices" className="min-h-full">
            <SlicePreviewGrid
              tiles={data.tiles}
              pixelWidth={data.capture.pixelWidth}
              pixelHeight={data.capture.pixelHeight}
              slices={state.slices}
              resolvedMaxEdge={state.resolvedMaxEdge}
              activeSliceIndex={state.activeSliceIndex}
              copiedIndexes={exporter.copiedIndexes}
              busySliceIndex={exporter.busySliceIndex}
              onSelectSlice={state.setActiveSliceIndex}
              onToggleSliceEnabled={state.toggleSliceEnabled}
              onCopySlice={(slice) => void exporter.copySlice(slice)}
              onDownloadSlice={(slice) => void exporter.downloadSlice(slice)}
            />
          </TabsContent>
        </main>

        <SliceConfigPanel
          preset={state.preset}
          customMaxEdge={state.customMaxEdge}
          imageFormat={state.imageFormat}
          pdfPageWidthPt={state.pdfPageWidthPt}
          pdfMarginPt={state.pdfMarginPt}
          onChangePreset={state.changePreset}
          onChangeCustomMaxEdge={state.changeCustomMaxEdge}
          onResetCuts={state.resetCuts}
          onResetCrop={state.resetCrop}
          onApplySuggestedCrop={
            suggestedCropBottom !== undefined &&
            suggestedCropBottom >= state.cropTop + MIN_SLICE_HEIGHT_PX &&
            suggestedCropBottom < state.cropBottom
              ? () => state.changeCrop(state.cropTop, suggestedCropBottom)
              : undefined
          }
          onChangeImageFormat={state.changeImageFormat}
          onChangePdfPageWidth={state.changePdfPageWidth}
          onChangePdfMargin={state.changePdfMargin}
        />
      </div>
    </Tabs>
  );
}

export function App() {
  const { resolvedTheme, toggleLightDark } = useTheme();
  const { loading, error, data, reload } = useWorkbenchCapture();

  if (loading) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
        <p className="text-sm font-medium">正在加载本地长截图...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex h-screen w-screen items-center justify-center p-6">
        <Card className="max-w-md text-center">
          <CardContent className="p-6">
            <AlertCircle className="mx-auto mb-3 h-8 w-8 text-destructive" />
            <h1 className="mb-1.5 text-base font-semibold">无法打开截图工作台</h1>
            <p className="mb-4 text-sm text-muted-foreground">{error ?? '未找到可用截图。'}</p>
            <Button size="sm" onClick={reload}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>重新加载</span>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <WorkbenchEditor
      key={data.capture.id}
      data={data}
      resolvedTheme={resolvedTheme}
      onToggleTheme={() => void toggleLightDark()}
    />
  );
}
