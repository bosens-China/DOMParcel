import { base64ToBytes } from './html-capture-utils';
import { sumCaptureTilesBytes } from './tile-layout';
import type { CaptureRecord, CaptureTile } from './types';

export const CAPTURE_UPLOAD_PORT_NAME = 'domparcel-capture-upload';
export const CAPTURE_UPLOAD_TIMEOUT_MS = 30_000;

export interface CaptureUploadMeta {
  url: string;
  title: string;
  cssWidth: number;
  cssHeight: number;
  scale: number;
  pixelWidth: number;
  pixelHeight: number;
  tileCount: number;
  suggestedCropBottom?: number | null;
  warnings: string[];
}

interface ActiveTileHeader {
  index: number;
  yOffset: number;
  width: number;
  height: number;
  mimeType: string;
}

export interface UploadPortLike {
  name: string;
  sender?: {
    tab?: {
      id?: number;
    };
  };
  postMessage: (message: Record<string, unknown>) => void;
  disconnect: () => void;
  onMessage: {
    addListener: (listener: (msg: unknown) => void) => void;
  };
  onDisconnect: {
    addListener: (listener: () => void) => void;
  };
}

export interface CaptureUploadHandlers {
  onSaving?: () => void;
  onSaveCapture: (record: CaptureRecord) => Promise<void>;
  timeoutMs?: number;
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function isValidUploadMeta(value: unknown): value is CaptureUploadMeta {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.url === 'string' &&
    typeof v.title === 'string' &&
    isPositiveFinite(v.cssWidth) &&
    isPositiveFinite(v.cssHeight) &&
    isPositiveFinite(v.scale) &&
    isPositiveFinite(v.pixelWidth) &&
    isPositiveFinite(v.pixelHeight) &&
    typeof v.tileCount === 'number' &&
    Number.isInteger(v.tileCount) &&
    v.tileCount > 0 &&
    (v.suggestedCropBottom == null ||
      (typeof v.suggestedCropBottom === 'number' &&
        Number.isInteger(v.suggestedCropBottom) &&
        v.suggestedCropBottom > 0 &&
        v.suggestedCropBottom < v.pixelHeight)) &&
    Array.isArray(v.warnings) &&
    v.warnings.every((item) => typeof item === 'string')
  );
}

function isValidTileHeader(value: Record<string, unknown>): ActiveTileHeader | null {
  const { index, yOffset, width, height, mimeType } = value;
  if (
    typeof index !== 'number' ||
    !Number.isInteger(index) ||
    index < 0 ||
    typeof yOffset !== 'number' ||
    !Number.isFinite(yOffset) ||
    yOffset < 0 ||
    !isPositiveFinite(width) ||
    !isPositiveFinite(height) ||
    typeof mimeType !== 'string' ||
    !mimeType.startsWith('image/')
  ) {
    return null;
  }
  return { index, yOffset, width, height, mimeType };
}

export function handleCaptureUploadPort(
  port: UploadPortLike,
  handlers: CaptureUploadHandlers,
): void {
  if (port.name !== CAPTURE_UPLOAD_PORT_NAME) return;

  const timeoutMs = handlers.timeoutMs ?? CAPTURE_UPLOAD_TIMEOUT_MS;
  let meta: CaptureUploadMeta | null = null;
  let activeTile: ActiveTileHeader | null = null;
  let tileChunks: Uint8Array<ArrayBuffer>[] = [];
  const tiles: CaptureTile[] = [];
  let disconnected = false;
  let aborted = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const cleanupBuffers = () => {
    meta = null;
    activeTile = null;
    tileChunks = [];
    tiles.length = 0;
  };

  const safePost = (payload: Record<string, unknown>) => {
    if (disconnected) return;
    try {
      port.postMessage(payload);
    } catch {
      // 标签页提前关闭时静默忽略
    }
  };

  const failUpload = (error: string, disconnectPort = false) => {
    if (aborted) return;
    aborted = true;
    clearTimer();
    cleanupBuffers();
    safePost({ ok: false, error });
    if (disconnectPort && !disconnected) {
      disconnected = true;
      try {
        port.disconnect();
      } catch {
        // 忽略重复断开错误
      }
    }
  };

  const refreshTimeout = () => {
    clearTimer();
    timer = setTimeout(() => {
      failUpload('长图数据传输超时，请重试。', true);
    }, timeoutMs);
  };

  refreshTimeout();

  port.onDisconnect.addListener(() => {
    disconnected = true;
    aborted = true;
    clearTimer();
    cleanupBuffers();
  });

  port.onMessage.addListener((raw: unknown) => {
    if (aborted) return;
    if (!raw || typeof raw !== 'object' || !('kind' in raw)) return;
    refreshTimeout();

    const msg = raw as Record<string, unknown>;

    if (msg.kind === 'start') {
      if (!isValidUploadMeta(msg.meta)) {
        failUpload('长图数据信息无效。');
        return;
      }
      meta = msg.meta;
      activeTile = null;
      tileChunks = [];
      tiles.length = 0;
      return;
    }

    if (msg.kind === 'tile-start') {
      if (!meta || activeTile !== null) {
        failUpload('长图分块顺序异常。');
        return;
      }
      const parsed = isValidTileHeader(msg);
      if (!parsed || parsed.index !== tiles.length) {
        failUpload('长图分块信息无效。');
        return;
      }
      activeTile = parsed;
      tileChunks = [];
      return;
    }

    if (msg.kind === 'tile-chunk') {
      if (!meta || !activeTile || typeof msg.base64 !== 'string') {
        failUpload('长图分块数据无效。');
        return;
      }
      try {
        tileChunks.push(base64ToBytes(msg.base64));
      } catch {
        failUpload('长图分块读取失败，请重试。');
      }
      return;
    }

    if (msg.kind === 'tile-end') {
      if (!meta || !activeTile || tileChunks.length === 0) {
        failUpload('长图分块数据不完整，请重试。');
        return;
      }
      const blob = new Blob(tileChunks, { type: activeTile.mimeType });
      if (blob.size === 0) {
        failUpload('长图分块数据为空，请重试。');
        return;
      }
      tiles.push({
        index: activeTile.index,
        yOffset: activeTile.yOffset,
        width: activeTile.width,
        height: activeTile.height,
        blob,
      });
      activeTile = null;
      tileChunks = [];
      return;
    }

    if (msg.kind === 'end') {
      if (!meta || activeTile !== null || tiles.length !== meta.tileCount) {
        failUpload('长图分块数量不完整，保存失败。');
        return;
      }
      aborted = true;
      clearTimer();

      const captureMeta = meta;
      const capturedTiles = [...tiles];
      cleanupBuffers();

      const captureId = crypto.randomUUID();
      const record: CaptureRecord = {
        id: captureId,
        url: captureMeta.url,
        title: captureMeta.title,
        capturedAt: Date.now(),
        cssWidth: captureMeta.cssWidth,
        cssHeight: captureMeta.cssHeight,
        scale: captureMeta.scale,
        pixelWidth: captureMeta.pixelWidth,
        pixelHeight: captureMeta.pixelHeight,
        tiles: capturedTiles,
        totalBytes: sumCaptureTilesBytes(capturedTiles),
        suggestedCropBottom: captureMeta.suggestedCropBottom ?? undefined,
        warnings: captureMeta.warnings,
      };

      handlers.onSaving?.();

      void handlers
        .onSaveCapture(record)
        .then(() => {
          safePost({ ok: true, captureId });
        })
        .catch((error) => {
          safePost({
            ok: false,
            error: error instanceof Error ? error.message : '保存长图失败。',
          });
        });
    }
  });
}
