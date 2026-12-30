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

export type RuntimeRequest =
  | { type: 'CAPTURE_ACTIVE_TAB' }
  | { type: 'GET_CAPTURE_STATUS' }
  | { type: 'OPEN_WORKBENCH'; captureId: string }
  | { type: 'OPEN_SETTINGS'; tab?: SettingsTabId }
  | { type: 'OPEN_SHORTCUTS_SETTINGS' }
  | { type: 'PROXY_FETCH_ASSET'; url: string }
  | { type: 'REFRESH_CONTEXT_MENUS' }
  | { type: 'REPORT_CAPTURE_PROGRESS'; message: string };

export type RuntimeResponse =
  { ok: true; captureId?: string; progress?: CaptureProgress } | { ok: false; error: string };

export type ProxyFetchResponse =
  | { ok: true; base64: string; mimeType: string; status: number }
  | { ok: false; error: string; status?: number };
