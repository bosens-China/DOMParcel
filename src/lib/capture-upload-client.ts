import {
  CAPTURE_UPLOAD_PORT_NAME,
  CAPTURE_UPLOAD_TIMEOUT_MS,
  type UploadPortLike,
} from './capture-upload';
import { bytesToBase64 } from './html-capture-utils';

export const UPLOAD_PACKET_BYTES = 1_500_000;

export interface EncodedCaptureTile {
  index: number;
  yOffset: number;
  width: number;
  height: number;
  mimeType: string;
  bytes: Uint8Array<ArrayBuffer>;
}

export interface UploadTilesPayload {
  url: string;
  title: string;
  cssWidth: number;
  cssHeight: number;
  scale: number;
  pixelWidth: number;
  pixelHeight: number;
  tiles: readonly EncodedCaptureTile[];
  suggestedCropBottom?: number;
  warnings: string[];
}

export function uploadTilesToBackground(
  payload: UploadTilesPayload,
  options?: {
    connectPort?: () => UploadPortLike;
    packetBytes?: number;
    timeoutMs?: number;
  },
): Promise<string> {
  const connectPort =
    options?.connectPort ?? (() => browser.runtime.connect({ name: CAPTURE_UPLOAD_PORT_NAME }));
  const packetBytes = options?.packetBytes ?? UPLOAD_PACKET_BYTES;
  const timeoutMs = options?.timeoutMs ?? CAPTURE_UPLOAD_TIMEOUT_MS;

  return new Promise((resolve, reject) => {
    const port = connectPort();
    let settled = false;
    let aborted = false;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const clearTimer = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const finishError = (message: string) => {
      if (settled) return;
      settled = true;
      aborted = true;
      clearTimer();
      try {
        port.disconnect();
      } catch {
        // 忽略已断开端口的重复关闭
      }
      reject(new Error(message));
    };

    const refreshTimeout = () => {
      clearTimer();
      timer = setTimeout(() => {
        finishError('传输长图到本地工作台超时，请重试。');
      }, timeoutMs);
    };

    refreshTimeout();

    port.onMessage.addListener((msg: unknown) => {
      if (settled || !msg || typeof msg !== 'object') return;
      const result = msg as { ok?: boolean; captureId?: string; error?: string };
      settled = true;
      clearTimer();
      port.disconnect();
      if (result.ok && result.captureId) {
        resolve(result.captureId);
      } else {
        reject(new Error(result.error ?? '保存长图到本地工作台失败。'));
      }
    });

    port.onDisconnect.addListener(() => {
      if (!settled) {
        settled = true;
        aborted = true;
        clearTimer();
        reject(new Error('与后台传输长图的连接意外中断，请重试。'));
      }
    });

    try {
      port.postMessage({
        kind: 'start',
        meta: {
          url: payload.url,
          title: payload.title,
          cssWidth: payload.cssWidth,
          cssHeight: payload.cssHeight,
          scale: payload.scale,
          pixelWidth: payload.pixelWidth,
          pixelHeight: payload.pixelHeight,
          tileCount: payload.tiles.length,
          suggestedCropBottom: payload.suggestedCropBottom,
          warnings: payload.warnings,
        },
      });

      for (const tile of payload.tiles) {
        if (aborted) return;
        refreshTimeout();

        port.postMessage({
          kind: 'tile-start',
          index: tile.index,
          yOffset: tile.yOffset,
          width: tile.width,
          height: tile.height,
          mimeType: tile.mimeType,
        });

        const { bytes } = tile;
        for (let offset = 0; offset < bytes.length; offset += packetBytes) {
          if (aborted) return;
          const packet = bytes.subarray(offset, Math.min(bytes.length, offset + packetBytes));
          port.postMessage({
            kind: 'tile-chunk',
            base64: bytesToBase64(packet),
          });
        }

        port.postMessage({ kind: 'tile-end' });
      }

      if (!aborted) {
        refreshTimeout();
        port.postMessage({ kind: 'end' });
      }
    } catch (err) {
      finishError(err instanceof Error ? err.message : '发送长图数据失败。');
    }
  });
}
