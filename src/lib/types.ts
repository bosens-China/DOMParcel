export type SlicePresetId = 'conservative' | 'chatgpt' | 'gemini' | 'original' | 'custom';

export type ImageExportFormat = 'png' | 'jpeg';

export type PdfExportMode = 'multi-page' | 'single-page';

export type ThemeMode = 'system' | 'light' | 'dark';

export type SettingsTabId = 'general' | 'about';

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
  /** Single full-page PNG rendered directly from the live HTML DOM */
  imageBlob: Blob;
  warnings?: string[];
}

export interface CaptureSummary {
  id: string;
  url: string;
  title: string;
  capturedAt: number;
  pixelWidth: number;
  pixelHeight: number;
  byteSize: number;
}

export interface SliceSegment {
  index: number;
  /** Start Y in original captured image pixels (inclusive) */
  yStart: number;
  /** End Y in original captured image pixels (exclusive) */
  yEnd: number;
  /** Height in original captured image pixels */
  sourceHeight: number;
  /** Output width after maxEdge scaling */
  outputWidth: number;
  /** Output height after maxEdge scaling */
  outputHeight: number;
  /** Whether the slice is included in batch exports */
  enabled: boolean;
}

export interface UserPreferences {
  theme: ThemeMode;
  defaultPreset: SlicePresetId;
  customMaxEdge: number;
  imageFormat: ImageExportFormat;
  jpegQuality: number;
  pdfMode: PdfExportMode;
  pdfPageWidthPt: number;
  pdfMarginPt: number;
}

export interface CaptureProgress {
  status: 'idle' | 'capturing' | 'saving' | 'done' | 'error';
  message?: string;
}

export type RuntimeRequest =
  | { type: 'CAPTURE_ACTIVE_TAB' }
  | { type: 'GET_CAPTURE_STATUS' }
  | { type: 'OPEN_WORKBENCH'; captureId: string }
  | { type: 'OPEN_SETTINGS'; tab?: SettingsTabId }
  | { type: 'PROXY_FETCH_ASSET'; url: string }
  | { type: 'REPORT_CAPTURE_PROGRESS'; message: string };

export type RuntimeResponse =
  { ok: true; captureId?: string; progress?: CaptureProgress } | { ok: false; error: string };

export type ProxyFetchResponse =
  | { ok: true; base64: string; mimeType: string; status: number }
  | { ok: false; error: string; status?: number };
