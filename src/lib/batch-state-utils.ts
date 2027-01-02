import { broadcastBackgroundMessage, openOrFocusWorkbench } from '@/lib/background-tabs';
import { refreshContextMenus } from '@/lib/context-menus';
import {
  getBatchCaptureSummaries,
  isCaptureExpired,
  loadPinnedMergedBatchId,
  saveCapture,
  savePinnedMergedBatchId,
} from '@/lib/storage';
import type {
  BackgroundBroadcastMessage,
  BatchCaptureItem,
  BatchCaptureItemStatus,
  BatchCaptureState,
  CaptureRecord,
  WorkbenchOpenReason,
} from '@/lib/types';

export const BATCH_STATE_STORAGE_KEY = 'domparcel:batch-state:v1';
export const BATCH_CAPTURE_CONCURRENCY = 2;
export const BATCH_ITEM_TIMEOUT_MS = 90_000;

const VALID_ITEM_STATUSES = new Set<BatchCaptureItemStatus>([
  'queued',
  'capturing',
  'saving',
  'done',
  'error',
]);

export interface BatchTabSnapshot {
  id?: number;
  title?: string;
  url?: string;
  discarded?: boolean;
}

export type RunHtmlCaptureResult = { ok: true; captureId: string } | { ok: false; error: string };

export interface BatchCaptureControllerDeps {
  activeCaptureTabIds: Set<number>;
  concurrency?: number;
  itemTimeoutMs?: number;
  getTab?: (tabId: number) => Promise<BatchTabSnapshot | undefined>;
  executeCaptureScript?: (tabId: number) => Promise<void>;
  sendRunCapture?: (tabId: number) => Promise<RunHtmlCaptureResult | undefined>;
  saveCapture?: (record: CaptureRecord) => Promise<void>;
  clearPinnedMergedBatch?: () => Promise<void>;
  refreshContextMenus?: () => Promise<void>;
  openWorkbench?: (
    captureId?: string,
    options?: { reason?: WorkbenchOpenReason; focus?: boolean },
  ) => Promise<void>;
  setBadgeText?: (text: string) => Promise<void>;
  broadcast?: (message: BackgroundBroadcastMessage) => void;
  loadPersistedState?: () => Promise<BatchCaptureState>;
  savePersistedState?: (state: BatchCaptureState) => Promise<void>;
  createBatchId?: () => string;
  now?: () => number;
}

export interface ResolvedBatchDeps {
  activeCaptureTabIds: Set<number>;
  concurrency: number;
  itemTimeoutMs: number;
  getTab: (tabId: number) => Promise<BatchTabSnapshot | undefined>;
  executeCaptureScript: (tabId: number) => Promise<void>;
  sendRunCapture: (tabId: number) => Promise<RunHtmlCaptureResult | undefined>;
  saveCapture: (record: CaptureRecord) => Promise<void>;
  clearPinnedMergedBatch: () => Promise<void>;
  refreshContextMenus: () => Promise<void>;
  openWorkbench: (
    captureId?: string,
    options?: { reason?: WorkbenchOpenReason; focus?: boolean },
  ) => Promise<void>;
  setBadgeText: (text: string) => Promise<void>;
  broadcast: (message: BackgroundBroadcastMessage) => void;
  loadPersistedState: () => Promise<BatchCaptureState>;
  savePersistedState: (state: BatchCaptureState) => Promise<void>;
  createBatchId: () => string;
  now: () => number;
}

export interface BatchCaptureController {
  getState: () => Promise<BatchCaptureState>;
  startBatch: (tabIds: readonly number[]) => Promise<BatchCaptureState>;
  retryItem: (batchIndex: number) => Promise<BatchCaptureState>;
  dismissItem: (batchIndex: number) => Promise<BatchCaptureState>;
  handleTabProgress: (tabId: number | undefined, message: string) => boolean;
  handleTabUploadSaving: (tabId: number | undefined) => boolean;
  handleTabUploadSaveCapture: (
    tabId: number | undefined,
    record: CaptureRecord,
  ) => Promise<{ handled: boolean; record?: CaptureRecord }>;
  handleCaptureDeleted: (captureId: string) => Promise<void>;
  handleAllCapturesCleared: () => Promise<void>;
  waitForIdle: () => Promise<void>;
}

export function createEmptyBatchState(): BatchCaptureState {
  return { batchId: null, createdAt: null, status: 'idle', items: [] };
}

export function cloneBatchState(state: BatchCaptureState): BatchCaptureState {
  return {
    batchId: state.batchId,
    createdAt: state.createdAt,
    status: state.status,
    items: state.items.map((item) => ({ ...item })),
  };
}

export function sanitizeBatchState(raw: unknown): BatchCaptureState {
  if (!raw || typeof raw !== 'object') return createEmptyBatchState();
  const obj = raw as Partial<BatchCaptureState>;
  const batchId = typeof obj.batchId === 'string' && obj.batchId.length > 0 ? obj.batchId : null;
  const createdAt =
    typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : null;

  if (!batchId || createdAt === null || isCaptureExpired(createdAt)) {
    return createEmptyBatchState();
  }

  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: BatchCaptureItem[] = [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<BatchCaptureItem>;
    if (
      typeof item.tabId !== 'number' ||
      typeof item.batchIndex !== 'number' ||
      !Number.isInteger(item.batchIndex) ||
      typeof item.title !== 'string' ||
      typeof item.url !== 'string' ||
      !item.status ||
      !VALID_ITEM_STATUSES.has(item.status)
    ) {
      continue;
    }
    items.push({
      tabId: item.tabId,
      batchIndex: item.batchIndex,
      title: item.title,
      url: item.url,
      status: item.status,
      ...(typeof item.progressMessage === 'string'
        ? { progressMessage: item.progressMessage }
        : {}),
      ...(typeof item.captureId === 'string' ? { captureId: item.captureId } : {}),
      ...(typeof item.error === 'string' ? { error: item.error } : {}),
    });
  }

  if (items.length === 0) return createEmptyBatchState();

  items.sort((a, b) => a.batchIndex - b.batchIndex);
  const status = obj.status === 'running' || obj.status === 'done' ? obj.status : 'done';
  return { batchId, createdAt, status, items };
}

export function recoverInterruptedBatchState(persisted: BatchCaptureState): {
  state: BatchCaptureState;
  recovered: boolean;
} {
  if (persisted.status !== 'running') {
    return { state: persisted, recovered: false };
  }

  const next = cloneBatchState(persisted);
  let recovered = false;
  for (const item of next.items) {
    if (item.status === 'queued' || item.status === 'capturing' || item.status === 'saving') {
      item.status = 'error';
      item.error = '后台服务已重启，该页面生成中断，可点击重试。';
      delete item.progressMessage;
      recovered = true;
    }
  }
  next.status = next.items.length > 0 ? 'done' : 'idle';
  return { state: next, recovered };
}

export async function loadPersistedBatchState(): Promise<BatchCaptureState> {
  try {
    const result = await browser.storage.local.get(BATCH_STATE_STORAGE_KEY);
    return sanitizeBatchState(result[BATCH_STATE_STORAGE_KEY]);
  } catch {
    return createEmptyBatchState();
  }
}

export async function savePersistedBatchState(state: BatchCaptureState): Promise<void> {
  try {
    if (state.status === 'idle' || !state.batchId || state.items.length === 0) {
      await browser.storage.local.remove(BATCH_STATE_STORAGE_KEY);
      return;
    }
    await browser.storage.local.set({ [BATCH_STATE_STORAGE_KEY]: state });
  } catch {
    // 忽略持久化失败，避免阻塞抓取队列
  }
}

export async function defaultSetBatchBadgeText(text: string): Promise<void> {
  try {
    await browser.action.setBadgeText({ text });
    if (text) {
      await browser.action.setBadgeBackgroundColor({ color: '#2563eb' });
    }
  } catch {
    // 忽略无 action 上下文时的徽标更新错误
  }
}

export async function getResolvedPinnedMergedBatchId(
  getSummaries: (batchId: string) => Promise<readonly unknown[]> = getBatchCaptureSummaries,
): Promise<string | null> {
  const pinnedId = await loadPinnedMergedBatchId();
  if (!pinnedId) return null;
  const remaining = await getSummaries(pinnedId);
  if (remaining.length >= 2) return pinnedId;
  await savePinnedMergedBatchId(null).catch(() => undefined);
  return null;
}

export async function setValidatedPinnedMergedBatch(
  batchId: string | null,
  getSummaries: (batchId: string) => Promise<readonly unknown[]> = getBatchCaptureSummaries,
): Promise<string | null> {
  const normalized =
    typeof batchId === 'string' && batchId.trim().length > 0 ? batchId.trim() : null;
  if (!normalized) {
    return savePinnedMergedBatchId(null);
  }
  const items = await getSummaries(normalized);
  if (items.length < 2) {
    throw new Error('该批次不足 2 张有效长图，无法设为右键合并 PDF 批次。');
  }
  return savePinnedMergedBatchId(normalized);
}

export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export function resolveBatchControllerDeps(deps: BatchCaptureControllerDeps): ResolvedBatchDeps {
  return {
    activeCaptureTabIds: deps.activeCaptureTabIds,
    concurrency: Math.max(1, Math.floor(deps.concurrency ?? BATCH_CAPTURE_CONCURRENCY)),
    itemTimeoutMs: deps.itemTimeoutMs ?? BATCH_ITEM_TIMEOUT_MS,
    getTab:
      deps.getTab ??
      (async (tabId: number) => {
        try {
          return await browser.tabs.get(tabId);
        } catch {
          return undefined;
        }
      }),
    executeCaptureScript:
      deps.executeCaptureScript ??
      (async (tabId: number) => {
        await browser.scripting.executeScript({ target: { tabId }, files: ['/html-capture.js'] });
      }),
    sendRunCapture:
      deps.sendRunCapture ??
      (async (tabId: number) =>
        (await browser.tabs.sendMessage(tabId, { type: 'RUN_HTML_CAPTURE' })) as
          RunHtmlCaptureResult | undefined),
    saveCapture: deps.saveCapture ?? saveCapture,
    clearPinnedMergedBatch:
      deps.clearPinnedMergedBatch ??
      (async () => {
        await savePinnedMergedBatchId(null);
      }),
    refreshContextMenus: deps.refreshContextMenus ?? refreshContextMenus,
    openWorkbench: deps.openWorkbench ?? openOrFocusWorkbench,
    setBadgeText: deps.setBadgeText ?? defaultSetBatchBadgeText,
    broadcast: deps.broadcast ?? broadcastBackgroundMessage,
    loadPersistedState: deps.loadPersistedState ?? loadPersistedBatchState,
    savePersistedState: deps.savePersistedState ?? savePersistedBatchState,
    createBatchId: deps.createBatchId ?? (() => crypto.randomUUID()),
    now: deps.now ?? (() => Date.now()),
  };
}
