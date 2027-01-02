import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Toaster } from 'sonner';
import { CaptureListSidebar } from '@/components/workbench/CaptureListSidebar';
import { openSettingsPage, WorkbenchEditor } from '@/components/workbench/WorkbenchEditor';
import { WorkbenchHeader } from '@/components/workbench/WorkbenchHeader';
import {
  BatchWaitingPlaceholder,
  CaptureErrorPlaceholder,
  EmptyHistoryPlaceholder,
} from '@/components/workbench/WorkbenchPlaceholders';
import { useTheme } from '@/hooks/useTheme';
import { useWorkbenchCapture } from '@/hooks/useWorkbenchCapture';
import { useWorkbenchHistory } from '@/hooks/useWorkbenchHistory';

export function App() {
  const { resolvedTheme, toggleLightDark } = useTheme();
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileConfigOpen, setMobileConfigOpen] = useState(false);
  const [activeBatchId, setActiveBatchId] = useState<string | undefined>(undefined);

  const editorLifecycleRef = useRef<{
    flush: () => Promise<void>;
    discard: () => void;
  } | null>(null);

  const registerEditorLifecycle = useCallback(
    (handlers: { flush: () => Promise<void>; discard: () => void }) => {
      editorLifecycleRef.current = handlers;
    },
    [],
  );

  const handleBeforeSwitch = useCallback(async () => {
    await editorLifecycleRef.current?.flush();
  }, []);

  const handleBeforeDeleteActive = useCallback(() => {
    editorLifecycleRef.current?.discard();
  }, []);

  const history = useWorkbenchHistory({
    activeCaptureBatchId: activeBatchId,
    onBeforeSwitch: handleBeforeSwitch,
    onBeforeDeleteActive: handleBeforeDeleteActive,
  });

  const {
    initialized,
    selectedCaptureId,
    selectCapture,
    batchState,
    batchSummaries,
    historyItems,
    historyHasMore,
    historyLoadingMore,
    editedIds,
    currentBatchCount,
    activeMergedBatch,
    batchCounts,
    loadMoreHistory,
    handleSelectedNotFound,
    deleteCaptureById,
    retryBatchItem,
    dismissBatchItem,
    setPinnedMergedBatch,
    markCapturesEdited,
  } = history;

  const capture = useWorkbenchCapture(initialized ? selectedCaptureId : null);

  const loadedBatchId = capture.data?.capture.batchId;
  if (loadedBatchId !== activeBatchId) {
    setActiveBatchId(loadedBatchId);
  }

  useEffect(() => {
    if (!capture.data) {
      document.title = 'DOMParcel · 长图工作台';
    }
  }, [capture.data]);

  useEffect(() => {
    if (capture.notFound && selectedCaptureId) {
      void handleSelectedNotFound();
    }
  }, [capture.notFound, selectedCaptureId, handleSelectedNotFound]);

  useEffect(() => {
    if (!mobileSidebarOpen && !mobileConfigOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        setMobileSidebarOpen(false);
        setMobileConfigOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSidebarOpen, mobileConfigOpen]);

  const handleSelectCapture = useCallback(
    (captureId: string) => {
      setMobileSidebarOpen(false);
      void selectCapture(captureId, { userInitiated: true });
    },
    [selectCapture],
  );

  const handlePlanSaved = useCallback(
    (captureId: string) => {
      markCapturesEdited([captureId]);
    },
    [markCapturesEdited],
  );

  const isBatchRunning = batchState.status === 'running';
  const batchCompletedCount = batchState.items.filter((item) => item.status === 'done').length;
  const batchTotalCount = batchState.items.length;

  const sidebarProps = {
    batchState,
    batchSummaries,
    historyItems,
    historyHasMore,
    historyLoadingMore,
    selectedCaptureId,
    editedIds,
    activeMergedBatchId: activeMergedBatch?.batchId ?? null,
    batchCounts,
    onSelectCapture: handleSelectCapture,
    onDeleteCapture: deleteCaptureById,
    onRetryBatchItem: retryBatchItem,
    onDismissBatchItem: dismissBatchItem,
    onLoadMoreHistory: loadMoreHistory,
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
      <Toaster position="top-center" theme={resolvedTheme} richColors closeButton />

      {desktopSidebarOpen && <CaptureListSidebar {...sidebarProps} className="hidden lg:flex" />}

      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 z-50 flex w-[280px] max-w-[85vw] shadow-xl">
            <CaptureListSidebar
              {...sidebarProps}
              onClose={() => setMobileSidebarOpen(false)}
              className="w-full"
            />
          </div>
        </div>
      )}

      {capture.data ? (
        <WorkbenchEditor
          key={capture.data.capture.id}
          data={capture.data}
          switching={capture.switching}
          resolvedTheme={resolvedTheme}
          desktopSidebarOpen={desktopSidebarOpen}
          isBatchRunning={isBatchRunning}
          currentBatchCount={currentBatchCount}
          activeMergedBatch={activeMergedBatch}
          mobileConfigOpen={mobileConfigOpen}
          onToggleDesktopSidebar={() => setDesktopSidebarOpen((open) => !open)}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          onSetMobileConfigOpen={setMobileConfigOpen}
          onToggleTheme={() => void toggleLightDark()}
          onPlanSaved={handlePlanSaved}
          onBatchPlansUpdated={markCapturesEdited}
          onSetPinnedMergedBatch={setPinnedMergedBatch}
          onRegisterLifecycle={registerEditorLifecycle}
        />
      ) : (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <WorkbenchHeader
            capture={null}
            desktopSidebarOpen={desktopSidebarOpen}
            isBatchRunning={isBatchRunning}
            resolvedTheme={resolvedTheme}
            onToggleDesktopSidebar={() => setDesktopSidebarOpen((open) => !open)}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
            onToggleTheme={() => void toggleLightDark()}
            onOpenSettings={openSettingsPage}
          />

          <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-canvas-ground">
            {!initialized || capture.loading ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-muted-foreground">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <p className="text-sm font-medium">正在加载本地长图…</p>
              </div>
            ) : capture.error ? (
              <CaptureErrorPlaceholder error={capture.error} onReload={capture.reload} />
            ) : isBatchRunning && batchCompletedCount === 0 ? (
              <BatchWaitingPlaceholder
                completedCount={batchCompletedCount}
                totalCount={batchTotalCount}
              />
            ) : (
              <EmptyHistoryPlaceholder
                hasOtherItems={historyItems.length > 0 || batchTotalCount > 0}
              />
            )}
          </main>
        </div>
      )}
    </div>
  );
}
