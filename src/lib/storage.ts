import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { MAX_CUSTOM_MAX_EDGE, MIN_CUSTOM_MAX_EDGE } from './slicing';
import type { CaptureRecord, CaptureSummary, UserPreferences } from './types';

const DB_NAME = 'domparcel-db';
const DB_VERSION = 2;
const STORE_CAPTURES = 'captures';

export const PREFERENCES_STORAGE_KEY = 'domparcel:preferences:v1';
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
  imageFormat: 'png',
  jpegQuality: 0.92,
  pdfPageWidthPt: 595,
  pdfMarginPt: 0,
};

export function isCaptureExpired(capturedAt: number, now = Date.now()): boolean {
  return now - capturedAt > CAPTURE_RETENTION_MS;
}

function clampPreferences(prefs: UserPreferences): UserPreferences {
  const customMaxEdge = Number.isFinite(prefs.customMaxEdge)
    ? Math.min(MAX_CUSTOM_MAX_EDGE, Math.max(MIN_CUSTOM_MAX_EDGE, Math.round(prefs.customMaxEdge)))
    : DEFAULT_PREFERENCES.customMaxEdge;
  const pdfPageWidthPt = Number.isFinite(prefs.pdfPageWidthPt)
    ? Math.min(4000, Math.max(200, Math.round(prefs.pdfPageWidthPt)))
    : DEFAULT_PREFERENCES.pdfPageWidthPt;
  const pdfMarginPt = Number.isFinite(prefs.pdfMarginPt)
    ? Math.min(120, Math.max(0, Math.round(prefs.pdfMarginPt)))
    : DEFAULT_PREFERENCES.pdfMarginPt;

  return {
    ...prefs,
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
        if (oldVersion < 2 && db.objectStoreNames.contains(STORE_CAPTURES)) {
          db.deleteObjectStore(STORE_CAPTURES);
        }
        if (!db.objectStoreNames.contains(STORE_CAPTURES)) {
          const store = db.createObjectStore(STORE_CAPTURES, { keyPath: 'id' });
          store.createIndex('capturedAt', 'capturedAt', { unique: false });
        }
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
  let removed = 0;

  let cursor = await index.openCursor(IDBKeyRange.upperBound(cutoff, true));
  while (cursor) {
    await cursor.delete();
    removed += 1;
    cursor = await cursor.continue();
  }

  await tx.done;
  return removed;
}

export async function saveCapture(record: CaptureRecord): Promise<void> {
  const db = await getDb();
  await db.put(STORE_CAPTURES, record);
  await pruneExpiredCaptures();
}

export async function getCapture(id: string): Promise<CaptureRecord | undefined> {
  const db = await getDb();
  const record = await db.get(STORE_CAPTURES, id);
  if (!record) return undefined;
  if (isCaptureExpired(record.capturedAt)) {
    void db.delete(STORE_CAPTURES, id).catch(() => undefined);
    return undefined;
  }
  return record;
}

export async function clearAllCaptures(): Promise<void> {
  const db = await getDb();
  await db.clear(STORE_CAPTURES);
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
    if (item.imageBlob instanceof Blob) {
      summaries.push({
        id: item.id,
        url: item.url,
        title: item.title,
        capturedAt: item.capturedAt,
        pixelWidth: item.pixelWidth,
        pixelHeight: item.pixelHeight,
        byteSize: item.imageBlob.size,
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
