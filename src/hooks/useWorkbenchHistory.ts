import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  addEditedCaptureIds,
  buildOrderedSelectableIds,
  EMPTY_BATCH_STATE,
  fetchBatchSummariesMap,
  fetchWorkbenchMetadata,
  findAdjacentCaptureId,
  findFirstDoneBatchCaptureId,
  HISTORY_PAGE_SIZE,
  loadInitialWorkbenchHistory,
  mergeUniqueCaptureSummaries,
  pickFallbackCaptureId,
  replaceUrlCaptureId,
  resolveBatchOverview,
  resolveWorkbenchSelectTarget,
  sendRuntimeBatchAction,
  type ActiveMergedBatchSummary,
} from '@/hooks/useWorkbenchHistoryHelpers';
import {
  listCaptureSummariesPage,
  listEditedCaptureIds,
  PINNED_MERGED_BATCH_STORAGE_KEY,
  SLICE_PLANS_STORAGE_KEY,
} from '@/lib/storage';
import type { BackgroundBroadcastMessage, BatchCaptureState, CaptureSummary } from '@/lib/types';

export interface UseWorkbenchHistoryOptions {
  activeCaptureBatchId?: string;
  onBeforeSwitch?: () => Promise<void>;
  onBeforeDeleteActive?: (captureId: string) => void;
}

export function useWorkbenchHistory(options?: UseWorkbenchHistoryOptions) {
  const [initialized, setInitialized] = useState(false);
  const [selectedCaptureId, setSelectedCaptureId] = useState<string | null>(null);
  const [batchState, setBatchState] = useState<BatchCaptureState>(EMPTY_BATCH_STATE);
  const [batchSummaries, setBatchSummaries] = useState<ReadonlyMap<string, CaptureSummary>>(
    () => new Map(),
  );
  const [historyItems, setHistoryItems] = useState<CaptureSummary[]>([]);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const [editedIds, setEditedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [activeMergedBatch, setActiveMergedBatch] = useState<ActiveMergedBatchSummary | null>(null);
  const [batchCounts, setBatchCounts] = useState<ReadonlyMap<string, number>>(() => new Map());

  const selectedIdRef = useRef<string | null>(null);
  const selectSeqRef = useRef<number>(0);
  const userPickedInBatchRef = useRef<string | null>(null);
  const historyLoadedCountRef = useRef<number>(HISTORY_PAGE_SIZE);
  const batchStateRef = useRef<BatchCaptureState>(EMPTY_BATCH_STATE);
  const batchSummariesRef = useRef<ReadonlyMap<string, CaptureSummary>>(new Map());
  const historyItemsRef = useRef<CaptureSummary[]>([]);
  const onBeforeSwitchRef = useRef(options?.onBeforeSwitch);
  const onBeforeDeleteActiveRef = useRef(options?.onBeforeDeleteActive);

  useEffect(() => {
    selectedIdRef.current = selectedCaptureId;
    batchStateRef.current = batchState;
    batchSummariesRef.current = batchSummaries;
    historyItemsRef.current = historyItems;
    onBeforeSwitchRef.current = options?.onBeforeSwitch;
    onBeforeDeleteActiveRef.current = options?.onBeforeDeleteActive;
  }, [
    selectedCaptureId,
    batchState,
    batchSummaries,
    historyItems,
    options?.onBeforeSwitch,
    options?.onBeforeDeleteActive,
  ]);

  const commitSelectedCaptureId = useCallback((nextId: string | null) => {
    selectSeqRef.current += 1;
    selectedIdRef.current = nextId;
    setSelectedCaptureId(nextId);
    replaceUrlCaptureId(nextId);
  }, []);

  const selectCapture = useCallback(
    async (nextId: string | null, switchOptions?: { userInitiated?: boolean }) => {
      if (
        switchOptions?.userInitiated &&
        batchStateRef.current.status === 'running' &&
        batchStateRef.current.batchId
      ) {
        userPickedInBatchRef.current = batchStateRef.current.batchId;
      }
      if (nextId === selectedIdRef.current) return;
      const seq = ++selectSeqRef.current;
      await onBeforeSwitchRef.current?.();
      if (selectSeqRef.current !== seq) return;
      commitSelectedCaptureId(nextId);
    },
    [commitSelectedCaptureId],
  );

  const refreshBatchSummaries = useCallback(async (batchId: string | null) => {
    const map = await fetchBatchSummariesMap(batchId);
    if (!map) return batchSummariesRef.current;
    setBatchSummaries(map);
    return map;
  }, []);

  const refreshMetadata = useCallback(async () => {
    const meta = await fetchWorkbenchMetadata();
    setEditedIds(meta.editedIds);
    setActiveMergedBatch(meta.activeMergedBatch);
    setBatchCounts(meta.batchCounts);
    return meta.activeMergedBatch;
  }, []);

  const refreshHistory = useCallback(async () => {
    const targetSize = Math.max(HISTORY_PAGE_SIZE, historyLoadedCountRef.current);
    const [page, batchMap] = await Promise.all([
      listCaptureSummariesPage(0, targetSize),
      refreshBatchSummaries(batchStateRef.current.batchId),
      refreshMetadata(),
    ]);
    setHistoryItems(page.items);
    setHistoryHasMore(page.hasMore);
    historyLoadedCountRef.current = Math.max(HISTORY_PAGE_SIZE, page.items.length);
    return { page, batchMap };
  }, [refreshBatchSummaries, refreshMetadata]);

  useEffect(() => {
    let active = true;
    void loadInitialWorkbenchHistory().then((result) => {
      if (!active) return;
      setBatchState(result.batchState);
      setBatchSummaries(result.batchSummaries);
      setHistoryItems(result.page.items);
      setHistoryHasMore(result.page.hasMore);
      historyLoadedCountRef.current = Math.max(HISTORY_PAGE_SIZE, result.page.items.length);
      setEditedIds(result.editedIds);
      setActiveMergedBatch(result.activeMergedBatch);
      setBatchCounts(result.batchCounts);
      commitSelectedCaptureId(result.initialId);
      setInitialized(true);
    });
    return () => {
      active = false;
    };
  }, [commitSelectedCaptureId]);

  useEffect(() => {
    const onMessage = (
      message: unknown,
      _sender: unknown,
      sendResponse: (response?: unknown) => void,
    ): undefined => {
      if (!message || typeof message !== 'object' || !('type' in message)) return undefined;
      const msg = message as BackgroundBroadcastMessage;

      if (msg.type === 'WORKBENCH_SELECT_CAPTURE') {
        sendResponse({ ok: true, handledBy: 'workbench' });
        void (async () => {
          const decision = await resolveWorkbenchSelectTarget({
            reason: msg.reason ?? 'manual',
            requestedCaptureId: msg.captureId,
            currentSelectedId: selectedIdRef.current,
            currentBatchState: batchStateRef.current,
            userPickedInBatchId: userPickedInBatchRef.current,
          });
          if (decision.shouldSwitch) await selectCapture(decision.nextCaptureId);
          await refreshHistory();
        })();
        return undefined;
      }

      if (msg.type === 'BATCH_STATE_UPDATED') {
        batchStateRef.current = msg.state;
        setBatchState(msg.state);
        void (async () => {
          const map = await refreshBatchSummaries(msg.state.batchId);
          if (!selectedIdRef.current) {
            const firstDone = findFirstDoneBatchCaptureId(msg.state);
            if (firstDone && (map.has(firstDone) || msg.state.status === 'running')) {
              commitSelectedCaptureId(firstDone);
            }
          }
        })();
        return undefined;
      }

      if (msg.type === 'CAPTURES_CHANGED') {
        void (async () => {
          if (msg.reason === 'cleared') {
            if (selectedIdRef.current) onBeforeDeleteActiveRef.current?.(selectedIdRef.current);
            commitSelectedCaptureId(null);
            await refreshHistory();
            return;
          }

          if (
            msg.reason === 'deleted' &&
            msg.captureId &&
            msg.captureId === selectedIdRef.current
          ) {
            onBeforeDeleteActiveRef.current?.(msg.captureId);
            const orderedBefore = buildOrderedSelectableIds(
              batchStateRef.current,
              batchSummariesRef.current,
              historyItemsRef.current,
            );
            const fallbackId = findAdjacentCaptureId(orderedBefore, msg.captureId);
            const { page } = await refreshHistory();
            if (selectedIdRef.current === msg.captureId) {
              const nextId =
                fallbackId && fallbackId !== msg.captureId
                  ? fallbackId
                  : (page.items[0]?.id ?? null);
              commitSelectedCaptureId(nextId);
            }
            return;
          }

          await refreshHistory();
          if (msg.reason === 'saved' && !selectedIdRef.current && msg.captureId) {
            commitSelectedCaptureId(msg.captureId);
          }
        })();
        return undefined;
      }

      return undefined;
    };

    const onStorageChange = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
      if (areaName !== 'local') return;
      if (SLICE_PLANS_STORAGE_KEY in changes) {
        void listEditedCaptureIds()
          .then((ids) => setEditedIds(ids))
          .catch(() => undefined);
      }
      if (PINNED_MERGED_BATCH_STORAGE_KEY in changes) {
        void resolveBatchOverview()
          .then((overview) => {
            setActiveMergedBatch(overview.activeMergedBatch);
            setBatchCounts(overview.batchCounts);
          })
          .catch(() => undefined);
      }
    };

    browser.runtime.onMessage.addListener(onMessage);
    browser.storage.onChanged.addListener(onStorageChange);
    return () => {
      browser.runtime.onMessage.removeListener(onMessage);
      browser.storage.onChanged.removeListener(onStorageChange);
    };
  }, [commitSelectedCaptureId, refreshBatchSummaries, refreshHistory, selectCapture]);

  const loadMoreHistory = useCallback(async () => {
    if (historyLoadingMore || !historyHasMore) return;
    setHistoryLoadingMore(true);
    try {
      const page = await listCaptureSummariesPage(
        historyItemsRef.current.length,
        HISTORY_PAGE_SIZE,
      );
      setHistoryItems((prev) => {
        const merged = mergeUniqueCaptureSummaries(prev, page.items);
        historyLoadedCountRef.current = Math.max(HISTORY_PAGE_SIZE, merged.length);
        return merged;
      });
      setHistoryHasMore(page.hasMore);
    } catch {
      toast.error('加载更多历史记录失败，请稍后重试');
    } finally {
      setHistoryLoadingMore(false);
    }
  }, [historyHasMore, historyLoadingMore]);

  const handleSelectedNotFound = useCallback(async () => {
    const { page, batchMap } = await refreshHistory();
    commitSelectedCaptureId(
      pickFallbackCaptureId(batchStateRef.current, batchMap, page.items, selectedIdRef.current),
    );
  }, [commitSelectedCaptureId, refreshHistory]);

  const deleteCaptureById = useCallback(
    async (captureId: string) => {
      const ordered = buildOrderedSelectableIds(
        batchStateRef.current,
        batchSummariesRef.current,
        historyItemsRef.current,
      );
      const deletingActive = captureId === selectedIdRef.current;
      const fallbackId = findAdjacentCaptureId(ordered, captureId);
      if (deletingActive) onBeforeDeleteActiveRef.current?.(captureId);

      const res = await sendRuntimeBatchAction({ type: 'DELETE_CAPTURE', captureId });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (deletingActive && selectedIdRef.current === captureId) {
        commitSelectedCaptureId(fallbackId);
      }
      await refreshHistory();
      toast.success('已删除 1 张长图');
    },
    [commitSelectedCaptureId, refreshHistory],
  );

  const runBatchItemMutation = useCallback(
    async (type: 'RETRY_BATCH_ITEM' | 'DISMISS_BATCH_ITEM', batchIndex: number) => {
      const res = await sendRuntimeBatchAction({ type, batchIndex });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.batchState) setBatchState(res.batchState);
    },
    [],
  );

  const retryBatchItem = useCallback(
    (batchIndex: number) => runBatchItemMutation('RETRY_BATCH_ITEM', batchIndex),
    [runBatchItemMutation],
  );

  const dismissBatchItem = useCallback(
    (batchIndex: number) => runBatchItemMutation('DISMISS_BATCH_ITEM', batchIndex),
    [runBatchItemMutation],
  );

  const setPinnedMergedBatch = useCallback(
    async (batchId: string | null) => {
      const res = await sendRuntimeBatchAction({ type: 'SET_PINNED_MERGED_BATCH', batchId });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const resolved = await refreshMetadata();
      if (batchId) {
        const count = resolved?.batchId === batchId ? resolved.count : 0;
        toast.success(count > 0 ? `已设为右键合并 PDF（${count} 个网页）` : '已设为右键合并 PDF');
      } else {
        toast.success('已恢复默认最近批次');
      }
    },
    [refreshMetadata],
  );

  const markCapturesEdited = useCallback((captureIds: readonly string[]) => {
    setEditedIds((prev) => addEditedCaptureIds(prev, captureIds));
  }, []);

  const currentBatchCount = options?.activeCaptureBatchId
    ? (batchCounts.get(options.activeCaptureBatchId) ?? 0)
    : 0;

  return {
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
  };
}
