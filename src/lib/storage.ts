import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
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
  pdfMode: 'multi-page',
  pdfPageWidthPt: 595,
  pdfMarginPt: 0,
};

export function isCaptureExpired(capturedAt: number, now = Date.now()): boolean {
  return now - capturedAt > CAPTURE_RETENTION_MS;
}

let dbPromise: Promise<IDBPDatabase<DomParcelDbSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<DomParcelDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<DomParcelDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (db.objectStoreNames.contains(STORE_CAPTURES)) {
          db.deleteObjectStore(STORE_CAPTURES);
        }
        const store = db.createObjectStore(STORE_CAPTURES, { keyPath: 'id' });
        store.createIndex('capturedAt', 'capturedAt', { unique: false });
      },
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
  await pruneExpiredCaptures();
  const db = await getDb();
  const record = await db.get(STORE_CAPTURES, id);
  if (!record) return undefined;
  if (isCaptureExpired(record.capturedAt)) {
    await db.delete(STORE_CAPTURES, id);
    return undefined;
  }
  return record;
}

export async function deleteCapture(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(STORE_CAPTURES, id);
}

export async function clearAllCaptures(): Promise<void> {
  const db = await getDb();
  await db.clear(STORE_CAPTURES);
}

export async function listCaptureSummaries(): Promise<CaptureSummary[]> {
  await pruneExpiredCaptures();
  const db = await getDb();
  const records = await db.getAll(STORE_CAPTURES);
  return records
    .filter((item) => item.imageBlob instanceof Blob && !isCaptureExpired(item.capturedAt))
    .sort((a, b) => b.capturedAt - a.capturedAt)
    .map((item) => ({
      id: item.id,
      url: item.url,
      title: item.title,
      capturedAt: item.capturedAt,
      pixelWidth: item.pixelWidth,
      pixelHeight: item.pixelHeight,
      byteSize: item.imageBlob.size,
    }));
}

export async function loadPreferences(): Promise<UserPreferences> {
  try {
    const result = await browser.storage.local.get(PREFERENCES_STORAGE_KEY);
    const saved = result[PREFERENCES_STORAGE_KEY] as Partial<UserPreferences> | undefined;
    if (!saved || typeof saved !== 'object') {
      return { ...DEFAULT_PREFERENCES };
    }
    return { ...DEFAULT_PREFERENCES, ...saved };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export async function savePreferences(partial: Partial<UserPreferences>): Promise<UserPreferences> {
  const current = await loadPreferences();
  const next = { ...current, ...partial };
  await browser.storage.local.set({ [PREFERENCES_STORAGE_KEY]: next });
  return next;
}
