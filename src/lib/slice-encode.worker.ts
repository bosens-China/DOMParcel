import { getImageFormatMeta } from './image-format';
import type { ImageExportFormat } from './types';

export interface WorkerSlicePart {
  bitmap: ImageBitmap;
  destY: number;
  destHeight: number;
}

export interface WorkerEncodeRequest {
  taskId: number;
  outputWidth: number;
  outputHeight: number;
  format: ImageExportFormat;
  jpegQuality: number;
  parts: WorkerSlicePart[];
}

export type WorkerEncodeResponse =
  | {
      taskId: number;
      ok: true;
      buffer: ArrayBuffer;
      mimeType: string;
      width: number;
      height: number;
    }
  | {
      taskId: number;
      ok: false;
      error: string;
    };

interface DedicatedWorkerScopeLike {
  onmessage: ((event: MessageEvent<WorkerEncodeRequest>) => void) | null;
  postMessage: (message: WorkerEncodeResponse, transfer?: Transferable[]) => void;
}

const workerScope = self as unknown as DedicatedWorkerScopeLike;

workerScope.onmessage = (event: MessageEvent<WorkerEncodeRequest>) => {
  const { taskId, outputWidth, outputHeight, format, jpegQuality, parts } = event.data;

  void (async () => {
    let canvas: OffscreenCanvas | null = null;
    try {
      canvas = new OffscreenCanvas(outputWidth, outputHeight);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('无法在工作线程创建图像画布上下文。');
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      if (format === 'jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outputWidth, outputHeight);
      }

      for (const part of parts) {
        ctx.drawImage(
          part.bitmap,
          0,
          0,
          part.bitmap.width,
          part.bitmap.height,
          0,
          part.destY,
          outputWidth,
          part.destHeight,
        );
        part.bitmap.close();
      }

      const formatMeta = getImageFormatMeta(format);
      const blob = await canvas.convertToBlob({
        type: formatMeta.mimeType,
        quality: formatMeta.lossy ? jpegQuality : undefined,
      });
      const buffer = await blob.arrayBuffer();

      workerScope.postMessage(
        {
          taskId,
          ok: true,
          buffer,
          mimeType: blob.type || formatMeta.mimeType,
          width: outputWidth,
          height: outputHeight,
        },
        [buffer],
      );
    } catch (error) {
      workerScope.postMessage({
        taskId,
        ok: false,
        error: error instanceof Error ? error.message : '切片并行编码失败，请稍后重试。',
      });
    } finally {
      for (const part of parts) {
        try {
          part.bitmap.close();
        } catch {
          // ImageBitmap 已释放时忽略
        }
      }
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
  })();
};
