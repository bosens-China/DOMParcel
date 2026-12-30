import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_PDF_MARGIN_PT, MAX_PDF_PAGE_WIDTH_PT, MIN_PDF_PAGE_WIDTH_PT } from './pdf-export';
import {
  loadPreferences,
  loadSlicePlan,
  PREFERENCES_STORAGE_KEY,
  savePreferences,
  saveSlicePlan,
  SLICE_PLANS_STORAGE_KEY,
} from './storage';

function stubBrowserStorage(initial: Record<string, unknown> = {}) {
  const store: Record<string, unknown> = { ...initial };
  vi.stubGlobal('browser', {
    storage: {
      local: {
        get: vi.fn(async (key: string) => ({ [key]: store[key] })),
        set: vi.fn(async (patch: Record<string, unknown>) => {
          Object.assign(store, patch);
        }),
        remove: vi.fn(async (key: string) => {
          delete store[key];
        }),
      },
    },
  });
  return store;
}

afterEach(() => vi.unstubAllGlobals());

describe('storage slice plan & preferences compatibility', () => {
  it('reads legacy stored CaptureSlicePlan containing jpegQuality and strips it cleanly', async () => {
    stubBrowserStorage({
      [SLICE_PLANS_STORAGE_KEY]: {
        'cap-legacy': {
          captureId: 'cap-legacy',
          preset: 'chatgpt',
          customMaxEdge: 1568,
          cropTop: 100,
          cropBottom: 3000,
          cutPoints: [1500],
          disabledIndexes: [0],
          imageFormat: 'webp',
          jpegQuality: 0.88,
          updatedAt: 1_700_000_000_000,
        },
      },
    });

    const plan = await loadSlicePlan('cap-legacy');
    expect(plan).toEqual({
      captureId: 'cap-legacy',
      preset: 'chatgpt',
      customMaxEdge: 1568,
      cropTop: 100,
      cropBottom: 3000,
      cutPoints: [1500],
      disabledIndexes: [0],
      imageFormat: 'webp',
      updatedAt: 1_700_000_000_000,
    });
    expect('jpegQuality' in (plan ?? {})).toBe(false);
  });

  it('persists and clamps per-capture PDF width and margin without affecting preferences', async () => {
    const store = stubBrowserStorage();

    await saveSlicePlan({
      captureId: 'cap-1',
      preset: 'conservative',
      customMaxEdge: 1568,
      cropTop: 0,
      cropBottom: 4000,
      cutPoints: [2000],
      disabledIndexes: [],
      imageFormat: 'png',
      pdfPageWidthPt: 99_999,
      pdfMarginPt: 999,
      updatedAt: 1_700_000_000_001,
    });

    const loaded = await loadSlicePlan('cap-1');
    expect(loaded?.pdfPageWidthPt).toBe(MAX_PDF_PAGE_WIDTH_PT);
    expect(loaded?.pdfMarginPt).toBe(MAX_PDF_MARGIN_PT);
    expect(store[PREFERENCES_STORAGE_KEY]).toBeUndefined();

    const savedPrefs = await savePreferences({ pdfPageWidthPt: 10, pdfMarginPt: -5 });
    expect(savedPrefs.pdfPageWidthPt).toBe(MIN_PDF_PAGE_WIDTH_PT);
    expect(savedPrefs.pdfMarginPt).toBe(0);
    expect((await loadPreferences()).pdfPageWidthPt).toBe(MIN_PDF_PAGE_WIDTH_PT);
  });
});
