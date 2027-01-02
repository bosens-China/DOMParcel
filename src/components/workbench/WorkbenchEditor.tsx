import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { CanvasStage } from '@/components/workbench/CanvasStage';
import { SliceConfigPanel } from '@/components/workbench/SliceConfigPanel';
import { SlicePreviewGrid } from '@/components/workbench/SlicePreviewGrid';
import { WorkbenchHeader } from '@/components/workbench/WorkbenchHeader';
import type { WorkbenchLoadedData } from '@/hooks/useWorkbenchCapture';
import { useWorkbenchExport } from '@/hooks/useWorkbenchExport';
import type { ActiveMergedBatchSummary } from '@/hooks/useWorkbenchHistoryHelpers';
import { useWorkbenchState } from '@/hooks/useWorkbenchState';
import { MIN_SLICE_HEIGHT_PX } from '@/lib/slicing';
import { applyBottomTrimToBatch, applyParamsToBatch, loadSlicePlan } from '@/lib/storage';
import type { RuntimeResponse, SettingsTabId } from '@/lib/types';

type WorkbenchTab = 'canvas' | 'slices';

export function openSettingsPage(tab: SettingsTabId) {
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

export interface WorkbenchEditorProps {
  data: WorkbenchLoadedData;
  switching: boolean;
  resolvedTheme: 'light' | 'dark';
  desktopSidebarOpen: boolean;
  isBatchRunning: boolean;
  currentBatchCount: number;
  activeMergedBatch: ActiveMergedBatchSummary | null;
  mobileConfigOpen: boolean;
  onToggleDesktopSidebar: () => void;
  onOpenMobileSidebar: () => void;
  onSetMobileConfigOpen: (open: boolean) => void;
  onToggleTheme: () => void;
  onPlanSaved: (captureId: string) => void;
  onBatchPlansUpdated: (updatedIds: readonly string[]) => void;
  onSetPinnedMergedBatch: (batchId: string | null) => Promise<void>;
  onRegisterLifecycle: (handlers: { flush: () => Promise<void>; discard: () => void }) => void;
}

export function WorkbenchEditor({
  data,
  switching,
  resolvedTheme,
  desktopSidebarOpen,
  isBatchRunning,
  currentBatchCount,
  activeMergedBatch,
  mobileConfigOpen,
  onToggleDesktopSidebar,
  onOpenMobileSidebar,
  onSetMobileConfigOpen,
  onToggleTheme,
  onPlanSaved,
  onBatchPlansUpdated,
  onSetPinnedMergedBatch,
  onRegisterLifecycle,
}: WorkbenchEditorProps) {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('canvas');
  const [zoomPercent, setZoomPercent] = useState<number | 'fit'>('fit');
  const [warningsDismissed, setWarningsDismissed] = useState(false);
  const [batchActionBusy, setBatchActionBusy] = useState(false);

  const state = useWorkbenchState(data, { onPlanSaved });
  const { suggestedCropBottom, batchId } = data.capture;

  useEffect(() => {
    onRegisterLifecycle({
      flush: state.flushPendingPlan,
      discard: state.discardPendingPlan,
    });
  }, [onRegisterLifecycle, state.flushPendingPlan, state.discardPendingPlan]);

  const exporter = useWorkbenchExport({
    data,
    slices: state.slices,
    cropTop: state.cropTop,
    cropBottom: state.cropBottom,
    resolvedMaxEdge: state.resolvedMaxEdge,
    imageFormat: state.imageFormat,
    pdfPageWidthPt: state.pdfPageWidthPt,
    pdfMarginPt: state.pdfMarginPt,
    revision: state.revision,
    onBeforeBatchExport: state.flushPendingPlan,
  });

  const handleApplyParamsToBatch = async () => {
    if (!batchId || currentBatchCount < 2) return;
    setBatchActionBusy(true);
    try {
      await state.flushPendingPlan();
      const result = await applyParamsToBatch(batchId, {
        preset: state.preset,
        customMaxEdge: state.customMaxEdge,
        imageFormat: state.imageFormat,
        pdfPageWidthPt: state.pdfPageWidthPt,
        pdfMarginPt: state.pdfMarginPt,
      });
      if (result.updatedIds.length > 0) {
        onBatchPlansUpdated(result.updatedIds);
        if (result.updatedIds.includes(data.capture.id)) {
          const refreshedPlan = await loadSlicePlan(data.capture.id).catch(() => undefined);
          if (refreshedPlan) {
            state.syncFromSavedPlan(refreshedPlan);
          }
        }
      }
      toast.success(`已同步参数到本批 ${result.totalCount} 张长图`);
    } catch {
      toast.error('同步参数到本批失败，请重试');
    } finally {
      setBatchActionBusy(false);
    }
  };

  const handleApplyBottomTrimToBatch = async () => {
    if (!batchId || currentBatchCount < 2) return;
    setBatchActionBusy(true);
    try {
      await state.flushPendingPlan();
      const result = await applyBottomTrimToBatch(batchId);
      if (result.updatedIds.length > 0) {
        onBatchPlansUpdated(result.updatedIds);
        if (result.updatedIds.includes(data.capture.id)) {
          const refreshedPlan = await loadSlicePlan(data.capture.id).catch(() => undefined);
          if (refreshedPlan) {
            state.syncFromSavedPlan(refreshedPlan);
          }
        }
      }
      if (result.updatedIds.length === 0) {
        toast.info('本批长图均无明显底部留白');
      } else if (result.skippedCount > 0) {
        toast.success(
          `已裁掉 ${result.updatedIds.length} 张，${result.skippedCount} 张无明显底部留白`,
        );
      } else {
        toast.success(`已裁掉 ${result.updatedIds.length} 张长图底部留白`);
      }
    } catch {
      toast.error('同步裁掉底部留白失败，请重试');
    } finally {
      setBatchActionBusy(false);
    }
  };

  const enabledSliceCount = state.slices.filter((slice) => slice.enabled).length;
  const warnings = data.capture.warnings ?? [];
  const showWarnings = !warningsDismissed && warnings.length > 0;
  const canApplySuggestedCrop =
    suggestedCropBottom !== undefined &&
    suggestedCropBottom >= state.cropTop + MIN_SLICE_HEIGHT_PX &&
    suggestedCropBottom < state.cropBottom;

  const configPanelProps = {
    preset: state.preset,
    customMaxEdge: state.customMaxEdge,
    imageFormat: state.imageFormat,
    pdfPageWidthPt: state.pdfPageWidthPt,
    pdfMarginPt: state.pdfMarginPt,
    differsFromGlobalDefaults: state.differsFromGlobalDefaults,
    currentBatchId: batchId,
    currentBatchCount,
    activeMergedBatch,
    batchActionBusy,
    onChangePreset: state.changePreset,
    onChangeCustomMaxEdge: state.changeCustomMaxEdge,
    onResetCuts: state.resetCuts,
    onResetCrop: state.resetCrop,
    onApplySuggestedCrop: canApplySuggestedCrop
      ? () => state.changeCrop(state.cropTop, suggestedCropBottom)
      : undefined,
    onApplyParamsToBatch: batchId && currentBatchCount >= 2 ? handleApplyParamsToBatch : undefined,
    onApplyBottomTrimToBatch:
      batchId && currentBatchCount >= 2 ? handleApplyBottomTrimToBatch : undefined,
    onSetPinnedMergedBatch,
    onChangeImageFormat: state.changeImageFormat,
    onChangePdfPageWidth: state.changePdfPageWidth,
    onChangePdfMargin: state.changePdfMargin,
    onSaveAsGlobalDefaults: () => void state.saveAsGlobalDefaults(),
    onOpenGlobalSettings: () => openSettingsPage('general'),
  };

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => setActiveTab(value as WorkbenchTab)}
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
    >
      <WorkbenchHeader
        capture={data.capture}
        desktopSidebarOpen={desktopSidebarOpen}
        isBatchRunning={isBatchRunning}
        resolvedTheme={resolvedTheme}
        enabledSliceCount={enabledSliceCount}
        totalSliceCount={state.slices.length}
        currentBatchCount={currentBatchCount}
        imageFormat={state.imageFormat}
        exportTask={exporter.exportTask}
        busySliceIndex={exporter.busySliceIndex}
        isFullImageCopied={exporter.isFullImageCopied}
        onToggleDesktopSidebar={onToggleDesktopSidebar}
        onOpenMobileSidebar={onOpenMobileSidebar}
        onOpenMobileConfig={() => onSetMobileConfigOpen(true)}
        onToggleTheme={onToggleTheme}
        onOpenSettings={openSettingsPage}
        onCopyFullImage={() => void exporter.copyFullImage()}
        onExportMultiPagePdf={() => void exporter.exportMultiPagePdf()}
        onExportSinglePagePdf={() => void exporter.exportSinglePagePdf()}
        onExportBatchMergedPdf={
          batchId && currentBatchCount >= 2 ? () => void exporter.exportBatchPdf() : undefined
        }
        onExportSlicesZip={() => void exporter.exportSlicesZip()}
        onDownloadFullOriginal={() => void exporter.downloadFullOriginal()}
      />

      {showWarnings && (
        <div className="flex items-start justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div className="flex flex-col gap-0.5">
              {warnings.map((text, idx) => (
                <p key={idx}>{text}</p>
              ))}
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="关闭提示"
            onClick={() => setWarningsDismissed(true)}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <main className="relative min-w-0 flex-1 overflow-hidden bg-canvas-ground">
          <TabsContent value="canvas" className="h-full">
            <CanvasStage
              capture={data.capture}
              tiles={data.tiles}
              cropTop={state.cropTop}
              cropBottom={state.cropBottom}
              cutPoints={state.cutPoints}
              slices={state.slices}
              zoomPercent={zoomPercent}
              activeSliceIndex={state.activeSliceIndex}
              onZoomChange={setZoomPercent}
              onChangeCrop={state.changeCrop}
              onMoveCut={state.moveCut}
              onInsertCut={state.insertCut}
              onRemoveCut={state.removeCut}
              onSelectSlice={state.setActiveSliceIndex}
              onToggleSliceEnabled={state.toggleSliceEnabled}
            />
          </TabsContent>

          <TabsContent value="slices" className="h-full overflow-auto">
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

          {switching && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-background/50 backdrop-blur-[1px]">
              <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground shadow-sm">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>正在切换长图…</span>
              </div>
            </div>
          )}
        </main>

        <SliceConfigPanel {...configPanelProps} className="hidden lg:flex" />
      </div>

      {mobileConfigOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-black/40"
            onClick={() => onSetMobileConfigOpen(false)}
          />
          <div className="fixed inset-y-0 right-0 z-50 flex w-[308px] max-w-[88vw] shadow-xl">
            <SliceConfigPanel
              {...configPanelProps}
              onClose={() => onSetMobileConfigOpen(false)}
              className="w-full"
            />
          </div>
        </div>
      )}
    </Tabs>
  );
}
