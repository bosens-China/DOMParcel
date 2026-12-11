import { describe, expect, it } from 'vitest';
import {
  CAPTURE_UPLOAD_PORT_NAME,
  handleCaptureUploadPort,
  type UploadPortLike,
} from './capture-upload';
import { uploadTilesToBackground } from './capture-upload-client';
import type { CaptureRecord } from './types';

function createMockPortPair(portName = CAPTURE_UPLOAD_PORT_NAME): {
  clientPort: UploadPortLike;
  serverPort: UploadPortLike;
} {
  const clientMessageListeners: Array<(msg: unknown) => void> = [];
  const serverMessageListeners: Array<(msg: unknown) => void> = [];
  const clientDisconnectListeners: Array<() => void> = [];
  const serverDisconnectListeners: Array<() => void> = [];
  let closed = false;

  const clientPort: UploadPortLike = {
    name: portName,
    postMessage(msg) {
      if (closed) throw new Error('Port closed');
      for (const fn of serverMessageListeners) fn(msg);
    },
    disconnect() {
      if (closed) return;
      closed = true;
      for (const fn of serverDisconnectListeners) fn();
    },
    onMessage: {
      addListener(fn) {
        clientMessageListeners.push(fn);
      },
    },
    onDisconnect: {
      addListener(fn) {
        clientDisconnectListeners.push(fn);
      },
    },
  };

  const serverPort: UploadPortLike = {
    name: portName,
    postMessage(msg) {
      if (closed) throw new Error('Port closed');
      for (const fn of clientMessageListeners) fn(msg);
    },
    disconnect() {
      if (closed) return;
      closed = true;
      for (const fn of clientDisconnectListeners) fn();
    },
    onMessage: {
      addListener(fn) {
        serverMessageListeners.push(fn);
      },
    },
    onDisconnect: {
      addListener(fn) {
        serverDisconnectListeners.push(fn);
      },
    },
  };

  return { clientPort, serverPort };
}

describe('capture-upload streaming protocol', () => {
  it('streams multi-tile WebP chunks end-to-end and reconstructs exact CaptureRecord', async () => {
    const { clientPort, serverPort } = createMockPortPair();
    let savedRecord: CaptureRecord | null = null;

    handleCaptureUploadPort(serverPort, {
      onSaveCapture: async (record) => {
        savedRecord = record;
      },
    });

    const tile0Bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7]);
    const tile1Bytes = new Uint8Array([10, 20, 30, 40, 50]);

    const captureId = await uploadTilesToBackground(
      {
        url: 'https://detail.tmall.com/item.htm?id=1',
        title: '测试商品详情页',
        cssWidth: 1280,
        cssHeight: 3000,
        scale: 2,
        pixelWidth: 2560,
        pixelHeight: 6000,
        suggestedCropBottom: 4000,
        tiles: [
          {
            index: 0,
            yOffset: 0,
            width: 2560,
            height: 4096,
            mimeType: 'image/webp',
            bytes: tile0Bytes,
          },
          {
            index: 1,
            yOffset: 4096,
            width: 2560,
            height: 1904,
            mimeType: 'image/webp',
            bytes: tile1Bytes,
          },
        ],
        warnings: [],
      },
      {
        connectPort: () => clientPort,
        packetBytes: 3, // 强制拆分为多个小分包验证重组
      },
    );

    expect(captureId).toBeTruthy();
    expect(savedRecord).not.toBeNull();
    expect(savedRecord!.id).toBe(captureId);
    expect(savedRecord!.tiles).toHaveLength(2);
    expect(savedRecord!.pixelHeight).toBe(6000);
    expect(savedRecord!.suggestedCropBottom).toBe(4000);
    expect(savedRecord!.totalBytes).toBe(tile0Bytes.byteLength + tile1Bytes.byteLength);

    const actual0 = new Uint8Array(await savedRecord!.tiles[0]!.blob.arrayBuffer());
    const actual1 = new Uint8Array(await savedRecord!.tiles[1]!.blob.arrayBuffer());
    expect(actual0).toEqual(tile0Bytes);
    expect(actual1).toEqual(tile1Bytes);
    expect(savedRecord!.tiles[0]!.blob.type).toBe('image/webp');
  });

  it('trips aborted circuit breaker on malformed sequence and rejects subsequent packets', () => {
    const { clientPort, serverPort } = createMockPortPair();
    const responses: Array<Record<string, unknown>> = [];
    let saveCalled = false;

    clientPort.onMessage.addListener((msg) => {
      responses.push(msg as Record<string, unknown>);
    });

    handleCaptureUploadPort(serverPort, {
      onSaveCapture: async () => {
        saveCalled = true;
      },
    });

    // 未发 start 直接发 tile-start，应立即熔断
    clientPort.postMessage({
      kind: 'tile-start',
      index: 0,
      yOffset: 0,
      width: 100,
      height: 100,
      mimeType: 'image/webp',
    });
    clientPort.postMessage({ kind: 'end' });

    expect(responses).toHaveLength(1);
    expect(responses[0]?.ok).toBe(false);
    expect(saveCalled).toBe(false);
  });

  it('unlocks and disconnects automatically when upload stalls past timeout', async () => {
    const { clientPort, serverPort } = createMockPortPair();
    let disconnected = false;
    clientPort.onDisconnect.addListener(() => {
      disconnected = true;
    });

    handleCaptureUploadPort(serverPort, {
      timeoutMs: 25,
      onSaveCapture: async () => undefined,
    });

    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(disconnected).toBe(true);
  });
});
