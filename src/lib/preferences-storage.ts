import { isValidImageExportFormat, LOSSY_IMAGE_QUALITY } from './image-format';
import {
  clampPdfMarginPt,
  clampPdfPageWidthPt,
  DEFAULT_PDF_MARGIN_PT,
  DEFAULT_PDF_PAGE_WIDTH_PT,
} from './pdf-export';
import { MAX_CUSTOM_MAX_EDGE, MIN_CUSTOM_MAX_EDGE } from './slicing';
import type { UserPreferences } from './types';

export const PREFERENCES_STORAGE_KEY = 'domparcel:preferences:v1';
export const PINNED_MERGED_BATCH_STORAGE_KEY = 'domparcel:pinned-merged-batch:v1';

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'system',
  defaultPreset: 'conservative',
  customMaxEdge: 1568,
  imageFormat: 'webp',
  jpegQuality: LOSSY_IMAGE_QUALITY,
  pdfPageWidthPt: DEFAULT_PDF_PAGE_WIDTH_PT,
  pdfMarginPt: DEFAULT_PDF_MARGIN_PT,
};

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

export async function loadPinnedMergedBatchId(): Promise<string | null> {
  const result = await browser.storage.local.get(PINNED_MERGED_BATCH_STORAGE_KEY);
  const raw = result[PINNED_MERGED_BATCH_STORAGE_KEY];
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
}

let pinnedBatchSaveChain: Promise<unknown> = Promise.resolve();

export function savePinnedMergedBatchId(batchId: string | null): Promise<string | null> {
  const normalized =
    typeof batchId === 'string' && batchId.trim().length > 0 ? batchId.trim() : null;
  const nextTask = pinnedBatchSaveChain.then(async () => {
    if (normalized) {
      await browser.storage.local.set({ [PINNED_MERGED_BATCH_STORAGE_KEY]: normalized });
    } else {
      await browser.storage.local.remove(PINNED_MERGED_BATCH_STORAGE_KEY);
    }
    return normalized;
  });
  pinnedBatchSaveChain = nextTask.catch(() => undefined);
  return nextTask;
}
