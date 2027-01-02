import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { findLatestMultiCaptureBatch, sortCapturesCanonically } from './capture-ordering';
import {
  DEFAULT_PREFERENCES,
  loadPinnedMergedBatchId,
  loadPreferences,
  savePinnedMergedBatchId,
} from './preferences-storage';
import {
  buildBatchBottomTrimSlicePlan,
  buildBatchParamSlicePlan,
  clearAllSlicePlans,
  loadAllSlicePlans,
  removeSlicePlans,
  saveSlicePlans,
  type BatchCapturePlanTarget,
} from './slice-plan-storage';
import { sumCaptureTilesBytes } from './tile-layout';
import type {
  BatchApplyResult,
  BatchBottomTrimResult,
  BatchSliceParamsPatch,
  CaptureRecord,
  CaptureSlicePlan,
  CaptureSummary,
  CaptureSummaryPage,
  LatestBatchInfo,
  UserPreferences,
} from './types';

export {
  computeContextMenuHistoryLimit,
  findLatestMultiCaptureBatch,
  resolveActiveMergedBatch,
  sortCapturesCanonically,
  type ActiveMergedBatch,
} from './capture-ordering';
export {
  DEFAULT_PREFERENCES,
  loadPinnedMergedBatchId,
  loadPreferences,
  PINNED_MERGED_BATCH_STORAGE_KEY,
  PREFERENCES_STORAGE_KEY,
  savePinnedMergedBatchId,
  savePreferences,
} from './preferences-storage';
export {
  buildBatchBottomTrimSlicePlan,
  buildBatchParamSlicePlan,
  listEditedCaptureIds,
  loadAllSlicePlans,
  loadSlicePlan,
  removeSlicePlans,
  saveSlicePlan,
  saveSlicePlans,
  SLICE_PLANS_STORAGE_KEY,
  type BatchCapturePlanTarget,
} from './slice-plan-storage';

const DB_NAME = 'domparcel-db';
const DB_VERSION = 3;
const STORE_CAPTURES = 'captures';

export const CAPTURE_RETENTION_DAYS = 7;
export const CAPTURE_RETENTION_MS = CAPTURE_RETENTION_DAYS * 24 * 60 * 60 * 1000;

interface DomParcelDbSchema extends DBSchema {
  captures: {
    key: string;
    value: CaptureRecord;
    indexes: { capturedAt: number };
  };
}

export function isCaptureExpired(capturedAt: number, now = Date.now()): boolean {
  return now - capturedAt > CAPTURE_RETENTION_MS;
}

let dbPromise: Promise<IDBPDatabase<DomParcelDbSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<DomParcelDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<DomParcelDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 3 && db.objectStoreNames.contains(STORE_CAPTURES)) {
          db.deleteObjectStore(STORE_CAPTURES);
        }
        if (!db.objectStoreNames.contains(STORE_CAPTURES)) {
          const store = db.createObjectStore(STORE_CAPTURES, { keyPath: 'id' });
          store.createIndex('capturedAt', 'capturedAt', { unique: false });
        }
      },
      blocking(_currentVersion, _blockedVersion, event) {
        (event.target as IDBDatabase | null)?.close();
        dbPromise = null;
      },
      terminated() {
        dbPromise = null;
      },
    }).catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

function hasValidCaptureTiles(record: CaptureRecord): boolean {
  const { tiles } = record;
  return (
    Array.isArray(tiles) &&
    tiles.length > 0 &&
    tiles.every(
      (tile) =>
        tile?.blob instanceof Blob &&
        tile.blob.size > 0 &&
        typeof tile.yOffset === 'number' &&
        Number.isFinite(tile.yOffset) &&
        typeof tile.width === 'number' &&
        Number.isFinite(tile.width) &&
        tile.width > 0 &&
        typeof tile.height === 'number' &&
        Number.isFinite(tile.height) &&
        tile.height > 0,
    )
  );
}

function resolveRecordBytes(record: CaptureRecord): number {
  if (typeof record.totalBytes === 'number' && record.totalBytes > 0) {
    return record.totalBytes;
  }
  return sumCaptureTilesBytes(record.tiles);
}

function toCaptureSummary(item: CaptureRecord): CaptureSummary {
  return {
    id: item.id,
    url: item.url,
    title: item.title,
    capturedAt: item.capturedAt,
    pixelWidth: item.pixelWidth,
    pixelHeight: item.pixelHeight,
    byteSize: resolveRecordBytes(item),
    ...(item.batchId !== undefined ? { batchId: item.batchId } : {}),
    ...(item.batchIndex !== undefined ? { batchIndex: item.batchIndex } : {}),
    ...(item.batchCreatedAt !== undefined ? { batchCreatedAt: item.batchCreatedAt } : {}),
  };
}

async function scanValidCaptures<T>(mapper: (item: CaptureRecord) => T | null): Promise<T[]> {
  const db = await getDb();
  const tx = db.transaction(STORE_CAPTURES, 'readonly');
  const index = tx.store.index('capturedAt');
  const results: T[] = [];
  let hasExpired = false;

  let cursor = await index.openCursor(null, 'prev');
  while (cursor) {
    const item = cursor.value;
    if (isCaptureExpired(item.capturedAt)) {
      hasExpired = true;
      break;
    }
    if (hasValidCaptureTiles(item)) {
      const mapped = mapper(item);
      if (mapped !== null) {
        results.push(mapped);
      }
    }
    cursor = await cursor.continue();
  }

  await tx.done;

  if (hasExpired) {
    void pruneExpiredCaptures().catch(() => undefined);
  }

  return results;
}

export async function pruneExpiredCaptures(now = Date.now()): Promise<number> {
  const db = await getDb();
  const cutoff = now - CAPTURE_RETENTION_MS;
  const tx = db.transaction(STORE_CAPTURES, 'readwrite');
  const index = tx.store.index('capturedAt');
  const removedIds: string[] = [];

  let cursor = await index.openCursor(IDBKeyRange.upperBound(cutoff, true));
  while (cursor) {
    removedIds.push(cursor.value.id);
    await cursor.delete();
    cursor = await cursor.continue();
  }

  await tx.done;

  if (removedIds.length > 0) {
    await removeSlicePlans(removedIds).catch(() => undefined);
  }

  return removedIds.length;
}

export async function saveCapture(record: CaptureRecord): Promise<void> {
  const db = await getDb();
  await db.put(STORE_CAPTURES, record);
  await pruneExpiredCaptures();
}

export async function deleteCapture(id: string): Promise<boolean> {
  const db = await getDb();
  const tx = db.transaction(STORE_CAPTURES, 'readwrite');
  const existing = await tx.store.get(id);
  if (existing) {
    await tx.store.delete(id);
  }
  await tx.done;
  await removeSlicePlans([id]).catch(() => undefined);
  if (existing?.batchId) {
    const pinnedId = await loadPinnedMergedBatchId().catch(() => null);
    if (pinnedId === existing.batchId) {
      const remaining = await getBatchCaptureSummaries(existing.batchId).catch(() => []);
      if (remaining.length < 2) {
        await savePinnedMergedBatchId(null).catch(() => undefined);
      }
    }
  }
  return Boolean(existing);
}

export async function getCapture(id: string): Promise<CaptureRecord | undefined> {
  const db = await getDb();
  const record = await db.get(STORE_CAPTURES, id);
  if (!record || !hasValidCaptureTiles(record)) return undefined;
  if (isCaptureExpired(record.capturedAt)) {
    void db.delete(STORE_CAPTURES, id).catch(() => undefined);
    void removeSlicePlans([id]).catch(() => undefined);
    return undefined;
  }
  return {
    ...record,
    totalBytes: resolveRecordBytes(record),
  };
}

async function loadAllOrderedCaptureSummaries(): Promise<CaptureSummary[]> {
  const summaries = await scanValidCaptures((item) => toCaptureSummary(item));
  return sortCapturesCanonically(summaries);
}

export async function getLatestCapture(): Promise<CaptureRecord | undefined> {
  const ordered = await loadAllOrderedCaptureSummaries();
  const first = ordered[0];
  return first ? getCapture(first.id) : undefined;
}

export async function clearAllCaptures(): Promise<void> {
  const db = await getDb();
  await db.clear(STORE_CAPTURES);
  await Promise.all([
    clearAllSlicePlans().catch(() => undefined),
    savePinnedMergedBatchId(null).catch(() => undefined),
  ]);
}

export async function listCaptureSummaries(limit?: number): Promise<CaptureSummary[]> {
  const ordered = await loadAllOrderedCaptureSummaries();
  return limit !== undefined ? ordered.slice(0, Math.max(0, Math.floor(limit))) : ordered;
}

export async function listCaptureSummariesPage(
  offset: number,
  limit: number,
): Promise<CaptureSummaryPage> {
  const ordered = await loadAllOrderedCaptureSummaries();
  const safeOffset = Math.max(0, Math.floor(offset));
  const safeLimit = Math.max(1, Math.floor(limit));
  const items = ordered.slice(safeOffset, safeOffset + safeLimit);
  return {
    items,
    hasMore: safeOffset + items.length < ordered.length,
    total: ordered.length,
  };
}

export async function getBatchCaptureSummaries(batchId: string): Promise<CaptureSummary[]> {
  if (!batchId) return [];
  const ordered = await loadAllOrderedCaptureSummaries();
  return ordered.filter((item) => item.batchId === batchId);
}

export async function getBatchCaptures(batchId: string): Promise<CaptureRecord[]> {
  if (!batchId) return [];
  const matched = await scanValidCaptures((item) =>
    item.batchId === batchId ? { ...item, totalBytes: resolveRecordBytes(item) } : null,
  );
  return sortCapturesCanonically(matched);
}

export async function getLatestValidBatch(minCount = 2): Promise<LatestBatchInfo | null> {
  const ordered = await loadAllOrderedCaptureSummaries();
  const detected = findLatestMultiCaptureBatch(ordered, minCount);
  if (!detected) return null;
  return {
    batchId: detected.batchId,
    createdAt: detected.createdAt,
    items: detected.items,
  };
}

async function loadBatchPlanTargets(batchId: string): Promise<BatchCapturePlanTarget[]> {
  if (!batchId) return [];
  const rawTargets = await scanValidCaptures((item) =>
    item.batchId === batchId
      ? {
          id: item.id,
          pixelWidth: item.pixelWidth,
          pixelHeight: item.pixelHeight,
          suggestedCropBottom: item.suggestedCropBottom,
          capturedAt: item.capturedAt,
          batchId: item.batchId,
          batchIndex: item.batchIndex,
          batchCreatedAt: item.batchCreatedAt,
        }
      : null,
  );

  return sortCapturesCanonically(rawTargets).map(
    ({ id, pixelWidth, pixelHeight, suggestedCropBottom }) => ({
      id,
      pixelWidth,
      pixelHeight,
      suggestedCropBottom,
    }),
  );
}

export async function applySlicePlanToBatch(
  batchId: string,
  updater: (
    capture: BatchCapturePlanTarget,
    existingPlan: CaptureSlicePlan | undefined,
    preferences: UserPreferences,
  ) => CaptureSlicePlan | null,
): Promise<BatchApplyResult> {
  const [targets, existingMap, preferences] = await Promise.all([
    loadBatchPlanTargets(batchId),
    loadAllSlicePlans(),
    loadPreferences().catch(() => ({ ...DEFAULT_PREFERENCES })),
  ]);

  if (targets.length === 0) {
    return { updatedIds: [], totalCount: 0 };
  }

  const nextPlans: CaptureSlicePlan[] = [];
  for (const target of targets) {
    const nextPlan = updater(target, existingMap[target.id], preferences);
    if (nextPlan) {
      nextPlans.push(nextPlan);
    }
  }

  if (nextPlans.length > 0) {
    await saveSlicePlans(nextPlans);
  }

  return {
    updatedIds: nextPlans.map((plan) => plan.captureId),
    totalCount: targets.length,
  };
}

export async function applyParamsToBatch(
  batchId: string,
  params: BatchSliceParamsPatch,
): Promise<BatchApplyResult> {
  const now = Date.now();
  return applySlicePlanToBatch(batchId, (capture, existingPlan, preferences) =>
    buildBatchParamSlicePlan(capture, existingPlan, params, preferences, now),
  );
}

export async function applyBottomTrimToBatch(batchId: string): Promise<BatchBottomTrimResult> {
  const now = Date.now();
  const result = await applySlicePlanToBatch(batchId, (capture, existingPlan, preferences) =>
    buildBatchBottomTrimSlicePlan(capture, existingPlan, preferences, now),
  );
  return {
    ...result,
    skippedCount: Math.max(0, result.totalCount - result.updatedIds.length),
  };
}
