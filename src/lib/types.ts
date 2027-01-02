export type SlicePresetId = 'conservative' | 'chatgpt' | 'gemini' | 'original' | 'custom';

export type ImageExportFormat = 'webp' | 'png' | 'jpeg';

export type PastePayloadMode = 'slices' | 'pdf';

export type ThemeMode = 'system' | 'light' | 'dark';

export type SettingsTabId = 'general' | 'about';

export interface CaptureSlicePlan {
  captureId: string;
  preset: SlicePresetId;
  customMaxEdge: number;
  cropTop: number;
  cropBottom: number;
  cutPoints: number[];
  disabledIndexes: number[];
  imageFormat: ImageExportFormat;
  pdfPageWidthPt?: number;
  pdfMarginPt?: number;
  updatedAt: number;
}

export interface BatchSliceParamsPatch {
  preset: SlicePresetId;
  customMaxEdge: number;
  imageFormat: ImageExportFormat;
  pdfPageWidthPt?: number;
  pdfMarginPt?: number;
}

export interface BatchApplyResult {
  updatedIds: string[];
  totalCount: number;
}

export interface BatchBottomTrimResult extends BatchApplyResult {
  skippedCount: number;
}

export interface CaptureTile {
  index: number;
  /** 该条带在整张长图中的起始物理像素 Y 坐标 */
  yOffset: number;
  /** 该条带的物理像素宽度 */
  width: number;
  /** 该条带的物理像素高度 */
  height: number;
  /** 条带图像数据（默认高质 image/webp，降级时为 image/png） */
  blob: Blob;
}

export interface CaptureRecord {
  id: string;
  url: string;
  title: string;
  capturedAt: number;
  cssWidth: number;
  cssHeight: number;
  scale: number;
  pixelWidth: number;
  pixelHeight: number;
  tiles: CaptureTile[];
  totalBytes: number;
  suggestedCropBottom?: number;
  warnings?: string[];
  batchId?: string;
  batchIndex?: number;
  batchCreatedAt?: number;
}

export interface CaptureSummary {
  id: string;
  url: string;
  title: string;
  capturedAt: number;
  pixelWidth: number;
  pixelHeight: number;
  byteSize: number;
  batchId?: string;
  batchIndex?: number;
  batchCreatedAt?: number;
}

export interface CaptureSummaryPage {
  items: CaptureSummary[];
  hasMore: boolean;
  total: number;
}

export interface LatestBatchInfo {
  batchId: string;
  createdAt: number;
  items: CaptureSummary[];
}

export interface CapturableTabInfo {
  id: number;
  title: string;
  url: string;
  favIconUrl?: string;
  active: boolean;
  highlighted: boolean;
  discarded: boolean;
}

export type BatchCaptureItemStatus = 'queued' | 'capturing' | 'saving' | 'done' | 'error';

export interface BatchCaptureItem {
  tabId: number;
  batchIndex: number;
  title: string;
  url: string;
  status: BatchCaptureItemStatus;
  progressMessage?: string;
  captureId?: string;
  error?: string;
}

export type BatchCaptureStatus = 'idle' | 'running' | 'done';

export interface BatchCaptureState {
  batchId: string | null;
  createdAt: number | null;
  status: BatchCaptureStatus;
  items: BatchCaptureItem[];
}

export interface SliceSegment {
  index: number;
  yStart: number;
  yEnd: number;
  sourceHeight: number;
  outputWidth: number;
  outputHeight: number;
  enabled: boolean;
}

export interface UserPreferences {
  theme: ThemeMode;
  defaultPreset: SlicePresetId;
  customMaxEdge: number;
  imageFormat: ImageExportFormat;
  jpegQuality: number;
  pdfPageWidthPt: number;
  pdfMarginPt: number;
}

export interface CaptureProgress {
  status: 'idle' | 'capturing' | 'saving' | 'done' | 'error';
  message?: string;
}

export type WorkbenchOpenReason = 'manual' | 'batch-complete' | 'single-capture';

export type RuntimeRequest =
  | { type: 'CAPTURE_ACTIVE_TAB' }
  | { type: 'GET_CAPTURE_STATUS' }
  | { type: 'OPEN_WORKBENCH'; captureId?: string; focus?: boolean }
  | { type: 'OPEN_SETTINGS'; tab?: SettingsTabId }
  | { type: 'OPEN_SHORTCUTS_SETTINGS' }
  | { type: 'PROXY_FETCH_ASSET'; url: string }
  | { type: 'REFRESH_CONTEXT_MENUS' }
  | { type: 'REPORT_CAPTURE_PROGRESS'; message: string }
  | { type: 'LIST_CAPTURABLE_TABS' }
  | { type: 'START_BATCH_CAPTURE'; tabIds: number[] }
  | { type: 'GET_BATCH_STATE' }
  | { type: 'RETRY_BATCH_ITEM'; batchIndex: number }
  | { type: 'DISMISS_BATCH_ITEM'; batchIndex: number }
  | { type: 'DELETE_CAPTURE'; captureId: string }
  | { type: 'CLEAR_ALL_CAPTURES' }
  | { type: 'GET_PINNED_MERGED_BATCH' }
  | { type: 'SET_PINNED_MERGED_BATCH'; batchId: string | null };

export type RuntimeResponse =
  | {
      ok: true;
      captureId?: string;
      batchId?: string | null;
      progress?: CaptureProgress;
      tabs?: CapturableTabInfo[];
      batchState?: BatchCaptureState;
    }
  | { ok: false; error: string };

export type BackgroundBroadcastMessage =
  | { type: 'BATCH_STATE_UPDATED'; state: BatchCaptureState }
  | {
      type: 'WORKBENCH_SELECT_CAPTURE';
      captureId?: string;
      reason?: WorkbenchOpenReason;
    }
  | {
      type: 'CAPTURES_CHANGED';
      reason: 'saved' | 'deleted' | 'cleared' | 'batch-updated';
      captureId?: string;
      batchId?: string;
    };

export type ProxyFetchResponse =
  | { ok: true; base64: string; mimeType: string; status: number }
  | { ok: false; error: string; status?: number };
