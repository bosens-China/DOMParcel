import {
  getBatchCaptureSummaries,
  listCaptureSummaries,
  listCaptureSummariesPage,
  listEditedCaptureIds,
  resolveActiveMergedBatch,
} from '@/lib/storage';
import type {
  BatchCaptureState,
  CaptureSummary,
  RuntimeResponse,
  WorkbenchOpenReason,
} from '@/lib/types';

export const HISTORY_PAGE_SIZE = 15;

export interface ActiveMergedBatchSummary {
  batchId: string;
  count: number;
  isPinned: boolean;
}

export const EMPTY_BATCH_STATE: BatchCaptureState = {
  batchId: null,
  createdAt: null,
  status: 'idle',
  items: [],
};

export function findFirstDoneBatchCaptureId(state: BatchCaptureState): string | null {
  const sorted = [...state.items].sort((a, b) => a.batchIndex - b.batchIndex);
  const doneItem = sorted.find((item) => item.status === 'done' && item.captureId);
  return doneItem?.captureId ?? null;
}

export function replaceUrlCaptureId(captureId: string | null): void {
  const url = new URL(window.location.href);
  if (captureId) {
    url.searchParams.set('id', captureId);
  } else {
    url.searchParams.delete('id');
  }
  window.history.replaceState(null, '', url.toString());
}

export function shouldPinBatchSection(
  batchState: BatchCaptureState,
  historyItems: readonly CaptureSummary[],
): boolean {
  return (
    batchState.items.length > 0 &&
    (batchState.status === 'running' ||
      batchState.items.some((item) => item.status !== 'done') ||
      historyItems[0]?.batchId === batchState.batchId)
  );
}

export function isCaptureInBatch(batchState: BatchCaptureState, captureId: string | null): boolean {
  if (!captureId) return false;
  return batchState.items.some((item) => item.captureId === captureId);
}

export function buildOrderedSelectableIds(
  batchState: BatchCaptureState,
  batchSummaries: ReadonlyMap<string, CaptureSummary>,
  historyItems: readonly CaptureSummary[],
): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();

  if (shouldPinBatchSection(batchState, historyItems)) {
    const sortedBatch = [...batchState.items].sort((a, b) => a.batchIndex - b.batchIndex);
    for (const item of sortedBatch) {
      if (item.status === 'done' && item.captureId && batchSummaries.has(item.captureId)) {
        if (!seen.has(item.captureId)) {
          seen.add(item.captureId);
          ordered.push(item.captureId);
        }
      }
    }
  }

  for (const item of historyItems) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      ordered.push(item.id);
    }
  }

  return ordered;
}

export function findAdjacentCaptureId(
  orderedIds: readonly string[],
  removedId: string,
): string | null {
  const idx = orderedIds.indexOf(removedId);
  if (idx < 0) return null;
  return orderedIds[idx + 1] ?? orderedIds[idx - 1] ?? null;
}

export async function fetchBatchState(): Promise<BatchCaptureState> {
  try {
    const res = (await browser.runtime.sendMessage({
      type: 'GET_BATCH_STATE',
    })) as RuntimeResponse | undefined;
    return res && res.ok && res.batchState ? res.batchState : EMPTY_BATCH_STATE;
  } catch {
    return EMPTY_BATCH_STATE;
  }
}

export async function fetchPinnedMergedBatchId(): Promise<string | null> {
  try {
    const res = (await browser.runtime.sendMessage({
      type: 'GET_PINNED_MERGED_BATCH',
    })) as RuntimeResponse | undefined;
    return res && res.ok && typeof res.batchId === 'string' && res.batchId ? res.batchId : null;
  } catch {
    return null;
  }
}

export interface BatchOverviewSummary {
  activeMergedBatch: ActiveMergedBatchSummary | null;
  batchCounts: ReadonlyMap<string, number>;
}

function countCapturesByBatch(summaries: readonly CaptureSummary[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of summaries) {
    if (item.batchId) {
      counts.set(item.batchId, (counts.get(item.batchId) ?? 0) + 1);
    }
  }
  return counts;
}

export async function resolveBatchOverview(): Promise<BatchOverviewSummary> {
  const [allSummaries, pinnedBatchId] = await Promise.all([
    listCaptureSummaries().catch(() => [] as CaptureSummary[]),
    fetchPinnedMergedBatchId(),
  ]);
  const batchCounts = countCapturesByBatch(allSummaries);
  const resolved = resolveActiveMergedBatch(allSummaries, pinnedBatchId, 2);
  return {
    activeMergedBatch: resolved
      ? {
          batchId: resolved.batchId,
          count: resolved.items.length,
          isPinned: resolved.isPinned,
        }
      : null,
    batchCounts,
  };
}

export async function loadInitialWorkbenchHistory() {
  const requestedId = new URLSearchParams(window.location.search).get('id');
  const [batchState, page, editedIds, batchOverview] = await Promise.all([
    fetchBatchState(),
    listCaptureSummariesPage(0, HISTORY_PAGE_SIZE).catch(() => ({
      items: [] as CaptureSummary[],
      hasMore: false,
      total: 0,
    })),
    listEditedCaptureIds().catch(() => new Set<string>()),
    resolveBatchOverview().catch(() => ({
      activeMergedBatch: null,
      batchCounts: new Map<string, number>(),
    })),
  ]);

  const batchList = batchState.batchId
    ? await getBatchCaptureSummaries(batchState.batchId).catch(() => [])
    : [];
  const batchSummaries = new Map(batchList.map((item) => [item.id, item]));

  let initialId: string | null = requestedId || null;
  if (!initialId) {
    const firstDone = findFirstDoneBatchCaptureId(batchState);
    if (firstDone && batchSummaries.has(firstDone)) {
      initialId = firstDone;
    } else if (batchState.status === 'running') {
      initialId = null;
    } else if (page.items[0]) {
      initialId = page.items[0].id;
    }
  }

  return {
    batchState,
    batchSummaries,
    page,
    editedIds,
    activeMergedBatch: batchOverview.activeMergedBatch,
    batchCounts: batchOverview.batchCounts,
    initialId,
  };
}

export function mergeUniqueCaptureSummaries(
  prev: readonly CaptureSummary[],
  incoming: readonly CaptureSummary[],
): CaptureSummary[] {
  const seen = new Set(prev.map((item) => item.id));
  return [...prev, ...incoming.filter((item) => !seen.has(item.id))];
}

export function addEditedCaptureIds(
  prev: ReadonlySet<string>,
  captureIds: readonly string[],
): ReadonlySet<string> {
  if (captureIds.length === 0) return prev;
  let changed = false;
  const next = new Set(prev);
  for (const id of captureIds) {
    if (!next.has(id)) {
      next.add(id);
      changed = true;
    }
  }
  return changed ? next : prev;
}

export async function fetchBatchSummariesMap(
  batchId: string | null,
): Promise<Map<string, CaptureSummary> | null> {
  if (!batchId) return new Map();
  try {
    const list = await getBatchCaptureSummaries(batchId);
    return new Map(list.map((item) => [item.id, item]));
  } catch {
    return null;
  }
}

export async function fetchWorkbenchMetadata() {
  const [editedIds, batchOverview] = await Promise.all([
    listEditedCaptureIds().catch(() => new Set<string>()),
    resolveBatchOverview().catch(() => ({
      activeMergedBatch: null,
      batchCounts: new Map<string, number>(),
    })),
  ]);
  return {
    editedIds,
    activeMergedBatch: batchOverview.activeMergedBatch,
    batchCounts: batchOverview.batchCounts,
  };
}

export async function resolveWorkbenchSelectTarget(params: {
  reason: WorkbenchOpenReason;
  requestedCaptureId?: string;
  currentSelectedId: string | null;
  currentBatchState: BatchCaptureState;
  userPickedInBatchId: string | null;
}): Promise<{ shouldSwitch: boolean; nextCaptureId: string | null }> {
  const { reason, requestedCaptureId, currentSelectedId, currentBatchState, userPickedInBatchId } =
    params;

  if (reason === 'single-capture') {
    return requestedCaptureId
      ? { shouldSwitch: true, nextCaptureId: requestedCaptureId }
      : { shouldSwitch: false, nextCaptureId: currentSelectedId };
  }

  if (reason === 'manual') {
    if (requestedCaptureId) {
      return { shouldSwitch: true, nextCaptureId: requestedCaptureId };
    }
    const activeBatch =
      currentBatchState.status === 'running' ? currentBatchState : await fetchBatchState();
    if (activeBatch.status === 'running' && !isCaptureInBatch(activeBatch, currentSelectedId)) {
      return {
        shouldSwitch: true,
        nextCaptureId: findFirstDoneBatchCaptureId(activeBatch),
      };
    }
    return { shouldSwitch: false, nextCaptureId: currentSelectedId };
  }

  if (!requestedCaptureId) {
    return { shouldSwitch: false, nextCaptureId: currentSelectedId };
  }
  const latestBatch =
    currentBatchState.batchId && isCaptureInBatch(currentBatchState, requestedCaptureId)
      ? currentBatchState
      : await fetchBatchState();
  const shouldSwitch =
    !currentSelectedId ||
    (!isCaptureInBatch(latestBatch, currentSelectedId) &&
      userPickedInBatchId !== latestBatch.batchId);
  return { shouldSwitch, nextCaptureId: requestedCaptureId };
}

export function pickFallbackCaptureId(
  batchState: BatchCaptureState,
  batchSummaries: ReadonlyMap<string, CaptureSummary>,
  historyItems: readonly CaptureSummary[],
  excludedId: string | null,
): string | null {
  if (shouldPinBatchSection(batchState, historyItems)) {
    const firstDone = findFirstDoneBatchCaptureId(batchState);
    if (firstDone && firstDone !== excludedId && batchSummaries.has(firstDone)) {
      return firstDone;
    }
  }
  return historyItems.find((item) => item.id !== excludedId)?.id ?? null;
}

export async function sendRuntimeBatchAction(
  message:
    | { type: 'DELETE_CAPTURE'; captureId: string }
    | { type: 'RETRY_BATCH_ITEM'; batchIndex: number }
    | { type: 'DISMISS_BATCH_ITEM'; batchIndex: number }
    | { type: 'SET_PINNED_MERGED_BATCH'; batchId: string | null },
): Promise<RuntimeResponse> {
  try {
    const res = (await browser.runtime.sendMessage(message)) as RuntimeResponse | undefined;
    return res ?? { ok: true };
  } catch {
    return { ok: false, error: '与后台通信失败，请稍后重试' };
  }
}
