import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { isValidImageExportFormat, LOSSY_IMAGE_QUALITY } from './image-format';
import {
  clampPdfMarginPt,
  clampPdfPageWidthPt,
  DEFAULT_PDF_MARGIN_PT,
  DEFAULT_PDF_PAGE_WIDTH_PT,
} from './pdf-export';
import { MAX_CUSTOM_MAX_EDGE, MIN_CUSTOM_MAX_EDGE } from './slicing';
import { sumCaptureTilesBytes } from './tile-layout';
import type { CaptureRecord, CaptureSlicePlan, CaptureSummary, UserPreferences } from './types';

const DB_NAME = 'domparcel-db';
const DB_VERSION = 3;
const STORE_CAPTURES = 'captures';

export const PREFERENCES_STORAGE_KEY = 'domparcel:preferences:v1';
export const SLICE_PLANS_STORAGE_KEY = 'domparcel:slice-plans:v1';
export const MAX_SAVED_SLICE_PLANS = 20;
export const CAPTURE_RETENTION_DAYS = 7;
export const CAPTURE_RETENTION_MS = CAPTURE_RETENTION_DAYS * 24 * 60 * 60 * 1000;

interface DomParcelDbSchema extends DBSchema {
  captures: {
    key: string;
    value: CaptureRecord;
    indexes: { capturedAt: number };
  };
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'system',
  defaultPreset: 'conservative',
  customMaxEdge: 1568,
  imageFormat: 'webp',
  jpegQuality: LOSSY_IMAGE_QUALITY,
  pdfPageWidthPt: DEFAULT_PDF_PAGE_WIDTH_PT,
  pdfMarginPt: DEFAULT_PDF_MARGIN_PT,
};

export function isCaptureExpired(capturedAt: number, now = Date.now()): boolean {
  return now - capturedAt > CAPTURE_RETENTION_MS;
}

function clampPreferences(prefs: UserPreferences): UserPreferences {
  const customMaxEdge = Number.isFinite(prefs.customMaxEdge)
    ? Math.min(MAX_CUSTOM_MAX_EDGE, Math.max(MIN_CUSTOM_MAX_EDGE, Math.round(prefs.customMaxEdge)))
    : DEFAULT_PREFERENCES.customMaxEdge;
  const pdfPageWidthPt = clampPdfPageWidthPt(
    prefs.pdfPageWidthPt,
    DEFAULT_PREFERENCES.pdfPageWidthPt,
  );
  const pdfMarginPt = clampPdfMarginPt(prefs.pdfMarginPt, DEFAULT_PREFERENCES.pdfMarginPt);

  const imageFormat = isValidImageExportFormat(prefs.imageFormat)
    ? prefs.imageFormat
    : DEFAULT_PREFERENCES.imageFormat;

  return {
    ...prefs,
    imageFormat,
    jpegQuality: LOSSY_IMAGE_QUALITY,
    customMaxEdge,
    pdfPageWidthPt,
    pdfMarginPt,
  };
}

let dbPromise: Promise<IDBPDatabase<DomParcelDbSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<DomParcelDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<DomParcelDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        // v3 起切换为分块 tiles 结构，不保留 v2 旧单图缓存，升级时直接重建避免残留无效大图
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
      // 打开失败时不永久缓存被拒绝的 Promise，便于后续重试
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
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

export async function getLatestCapture(): Promise<CaptureRecord | undefined> {
  const db = await getDb();
  const tx = db.transaction(STORE_CAPTURES, 'readonly');
  const index = tx.store.index('capturedAt');

  let cursor = await index.openCursor(null, 'prev');
  let latest: CaptureRecord | undefined;
  let hasExpired = false;

  while (cursor) {
    const item = cursor.value;
    if (isCaptureExpired(item.capturedAt)) {
      hasExpired = true;
      break;
    }
    if (hasValidCaptureTiles(item)) {
      latest = {
        ...item,
        totalBytes: resolveRecordBytes(item),
      };
      break;
    }
    cursor = await cursor.continue();
  }

  await tx.done;

  if (hasExpired) {
    void pruneExpiredCaptures().catch(() => undefined);
  }

  return latest;
}

export async function clearAllCaptures(): Promise<void> {
  const db = await getDb();
  await db.clear(STORE_CAPTURES);
  await browser.storage.local.remove(SLICE_PLANS_STORAGE_KEY).catch(() => undefined);
}

/**
 * 按时间倒序游标扫描本地截图，避免在弹窗场景一次性把历史大图全部拉入内存。
 */
export async function listCaptureSummaries(limit?: number): Promise<CaptureSummary[]> {
  const db = await getDb();
  const tx = db.transaction(STORE_CAPTURES, 'readonly');
  const index = tx.store.index('capturedAt');
  const summaries: CaptureSummary[] = [];
  let hasExpired = false;

  let cursor = await index.openCursor(null, 'prev');
  while (cursor) {
    const item = cursor.value;
    if (isCaptureExpired(item.capturedAt)) {
      hasExpired = true;
      break;
    }
    if (hasValidCaptureTiles(item)) {
      summaries.push({
        id: item.id,
        url: item.url,
        title: item.title,
        capturedAt: item.capturedAt,
        pixelWidth: item.pixelWidth,
        pixelHeight: item.pixelHeight,
        byteSize: resolveRecordBytes(item),
      });
      if (limit !== undefined && summaries.length >= limit) {
        break;
      }
    }
    cursor = await cursor.continue();
  }

  await tx.done;

  if (hasExpired) {
    void pruneExpiredCaptures().catch(() => undefined);
  }

  return summaries;
}

export async function loadPreferences(): Promise<UserPreferences> {
  const result = await browser.storage.local.get(PREFERENCES_STORAGE_KEY);
  const saved = result[PREFERENCES_STORAGE_KEY] as Partial<UserPreferences> | undefined;
  if (!saved || typeof saved !== 'object') {
    return { ...DEFAULT_PREFERENCES };
  }
  return clampPreferences({ ...DEFAULT_PREFERENCES, ...saved });
}

let prefSaveChain: Promise<unknown> = Promise.resolve();

export function savePreferences(partial: Partial<UserPreferences>): Promise<UserPreferences> {
  const nextTask = prefSaveChain.then(async () => {
    const current = await loadPreferences().catch(() => ({ ...DEFAULT_PREFERENCES }));
    const next = clampPreferences({ ...current, ...partial });
    await browser.storage.local.set({ [PREFERENCES_STORAGE_KEY]: next });
    return next;
  });
  prefSaveChain = nextTask.catch(() => undefined);
  return nextTask;
}

const VALID_PRESET_IDS = new Set(['conservative', 'chatgpt', 'gemini', 'original', 'custom']);

function isFiniteNumberArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'number' && Number.isFinite(item))
  );
}

function isOptionalFiniteNumber(value: unknown): value is number | undefined {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value));
}

function isValidSlicePlan(value: unknown): value is CaptureSlicePlan {
  if (!value || typeof value !== 'object') return false;
  const plan = value as Partial<CaptureSlicePlan>;
  return (
    typeof plan.captureId === 'string' &&
    plan.captureId.length > 0 &&
    typeof plan.preset === 'string' &&
    VALID_PRESET_IDS.has(plan.preset) &&
    typeof plan.customMaxEdge === 'number' &&
    Number.isFinite(plan.customMaxEdge) &&
    typeof plan.cropTop === 'number' &&
    Number.isFinite(plan.cropTop) &&
    typeof plan.cropBottom === 'number' &&
    Number.isFinite(plan.cropBottom) &&
    isFiniteNumberArray(plan.cutPoints) &&
    isFiniteNumberArray(plan.disabledIndexes) &&
    isValidImageExportFormat(plan.imageFormat) &&
    isOptionalFiniteNumber(plan.pdfPageWidthPt) &&
    isOptionalFiniteNumber(plan.pdfMarginPt) &&
    typeof plan.updatedAt === 'number' &&
    Number.isFinite(plan.updatedAt)
  );
}

function sanitizeSlicePlan(plan: CaptureSlicePlan): CaptureSlicePlan {
  const sanitized: CaptureSlicePlan = {
    captureId: plan.captureId,
    preset: plan.preset,
    customMaxEdge: Math.min(
      MAX_CUSTOM_MAX_EDGE,
      Math.max(MIN_CUSTOM_MAX_EDGE, Math.round(plan.customMaxEdge)),
    ),
    cropTop: plan.cropTop,
    cropBottom: plan.cropBottom,
    cutPoints: plan.cutPoints,
    disabledIndexes: plan.disabledIndexes,
    imageFormat: plan.imageFormat,
    updatedAt: plan.updatedAt,
  };
  if (plan.pdfPageWidthPt !== undefined) {
    sanitized.pdfPageWidthPt = clampPdfPageWidthPt(plan.pdfPageWidthPt);
  }
  if (plan.pdfMarginPt !== undefined) {
    sanitized.pdfMarginPt = clampPdfMarginPt(plan.pdfMarginPt);
  }
  return sanitized;
}

let slicePlanSaveChain: Promise<unknown> = Promise.resolve();

function readValidSlicePlanMap(raw: unknown): Record<string, CaptureSlicePlan> {
  const map: Record<string, CaptureSlicePlan> = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
      if (isValidSlicePlan(entry) && entry.captureId === id) {
        map[id] = sanitizeSlicePlan(entry);
      }
    }
  }
  return map;
}

export function removeSlicePlans(captureIds: readonly string[]): Promise<void> {
  if (captureIds.length === 0) return Promise.resolve();
  const idSet = new Set(captureIds);
  const nextTask = slicePlanSaveChain.then(async () => {
    const result = await browser.storage.local.get(SLICE_PLANS_STORAGE_KEY);
    const map = readValidSlicePlanMap(result[SLICE_PLANS_STORAGE_KEY]);
    let changed = false;
    for (const id of idSet) {
      if (id in map) {
        delete map[id];
        changed = true;
      }
    }
    if (changed) {
      await browser.storage.local.set({ [SLICE_PLANS_STORAGE_KEY]: map });
    }
  });
  slicePlanSaveChain = nextTask.catch(() => undefined);
  return nextTask;
}

export function saveSlicePlan(plan: CaptureSlicePlan): Promise<void> {
  const nextTask = slicePlanSaveChain.then(async () => {
    const result = await browser.storage.local.get(SLICE_PLANS_STORAGE_KEY);
    const map = readValidSlicePlanMap(result[SLICE_PLANS_STORAGE_KEY]);

    map[plan.captureId] = sanitizeSlicePlan(plan);

    const sortedEntries = Object.entries(map)
      .sort((a, b) => (b[1].updatedAt ?? 0) - (a[1].updatedAt ?? 0))
      .slice(0, MAX_SAVED_SLICE_PLANS);

    await browser.storage.local.set({
      [SLICE_PLANS_STORAGE_KEY]: Object.fromEntries(sortedEntries),
    });
  });

  slicePlanSaveChain = nextTask.catch(() => undefined);
  return nextTask;
}

export async function loadSlicePlan(captureId: string): Promise<CaptureSlicePlan | undefined> {
  const result = await browser.storage.local.get(SLICE_PLANS_STORAGE_KEY);
  const map = readValidSlicePlanMap(result[SLICE_PLANS_STORAGE_KEY]);
  return map[captureId];
}
