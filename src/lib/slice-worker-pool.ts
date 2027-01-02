import type {
  WorkerEncodeRequest,
  WorkerEncodeResponse,
  WorkerSlicePart,
} from './slice-encode.worker';
import workerScript from './slice-encode.worker.ts?worker&url';
import type { ImageExportFormat } from './types';

const MAX_WORKER_POOL_SIZE = 4;
const WORKER_IDLE_TTL_MS = 30_000;

export interface PreparedWorkerSlice {
  outputWidth: number;
  outputHeight: number;
  parts: WorkerSlicePart[];
}

export interface EncodedSliceBuffer {
  buffer: ArrayBuffer;
  mimeType: string;
  width: number;
  height: number;
}

interface QueuedTask {
  prepare: () => Promise<PreparedWorkerSlice>;
  format: ImageExportFormat;
  jpegQuality: number;
  resolve: (result: EncodedSliceBuffer) => void;
  reject: (error: Error) => void;
}

interface PooledWorkerSlot {
  worker: Worker;
  busy: boolean;
  activeTask: {
    taskId: number;
    resolve: (result: EncodedSliceBuffer) => void;
    reject: (error: Error) => void;
  } | null;
}

let nextTaskId = 1;
let workerPoolUnsupported = false;
let hasWorkerEverSucceeded = false;
let idleCleanupTimer: ReturnType<typeof setTimeout> | null = null;
const pool: PooledWorkerSlot[] = [];
const queue: QueuedTask[] = [];

function resolvePoolLimit(): number {
  const cores =
    typeof navigator !== 'undefined' && Number.isFinite(navigator.hardwareConcurrency)
      ? navigator.hardwareConcurrency
      : 2;
  return Math.max(1, Math.min(MAX_WORKER_POOL_SIZE, Math.floor(cores)));
}

// WXT 开发时脚本可能来自 HTTP 服务器。Chrome 会直接终止跨源创建 Worker 的
// 扩展页面，无法靠 try/catch 或 onerror 恢复。先校验 Vite 实际输出的地址。
function resolveWorkerUrl(): URL | null {
  if (typeof location === 'undefined' || !location.host) return null;
  try {
    const url = new URL(workerScript, location.href);
    return url.protocol === location.protocol && url.host === location.host ? url : null;
  } catch {
    return null;
  }
}

const workerUrl = resolveWorkerUrl();

export function isSliceWorkerSupported(): boolean {
  return (
    !workerPoolUnsupported &&
    typeof Worker !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined' &&
    typeof createImageBitmap === 'function' &&
    workerUrl !== null
  );
}

function clearIdleTimer(): void {
  if (idleCleanupTimer !== null) {
    clearTimeout(idleCleanupTimer);
    idleCleanupTimer = null;
  }
}

function scheduleIdleShutdownIfInactive(): void {
  clearIdleTimer();
  if (queue.length > 0 || pool.some((slot) => slot.busy)) {
    return;
  }
  idleCleanupTimer = setTimeout(() => {
    idleCleanupTimer = null;
    if (queue.length > 0 || pool.some((slot) => slot.busy)) {
      return;
    }
    while (pool.length > 0) {
      const slot = pool.pop();
      slot?.worker.terminate();
    }
  }, WORKER_IDLE_TTL_MS);
}

function removeSlot(target: PooledWorkerSlot): void {
  const idx = pool.indexOf(target);
  if (idx >= 0) {
    pool.splice(idx, 1);
  }
  try {
    target.worker.terminate();
  } catch {
    // 忽略已销毁 Worker 的终止错误
  }
}

function createWorkerSlot(): PooledWorkerSlot | null {
  if (!workerUrl) return null;
  try {
    const worker = new Worker(workerUrl, { type: 'module' });

    const slot: PooledWorkerSlot = {
      worker,
      busy: false,
      activeTask: null,
    };

    worker.onmessage = (event: MessageEvent<WorkerEncodeResponse>) => {
      const msg = event.data;
      const current = slot.activeTask;
      if (!current || !msg || msg.taskId !== current.taskId) {
        return;
      }
      slot.activeTask = null;
      slot.busy = false;

      if (msg.ok) {
        hasWorkerEverSucceeded = true;
        current.resolve({
          buffer: msg.buffer,
          mimeType: msg.mimeType,
          width: msg.width,
          height: msg.height,
        });
      } else {
        current.reject(new Error(msg.error || '切片生成失败，请重试。'));
      }

      dispatchNext();
      scheduleIdleShutdownIfInactive();
    };

    const handleWorkerCrash = (reason: string) => {
      const current = slot.activeTask;
      slot.activeTask = null;
      slot.busy = false;
      removeSlot(slot);
      if (!hasWorkerEverSucceeded) {
        workerPoolUnsupported = true;
      }
      if (current) {
        current.reject(new Error(hasWorkerEverSucceeded ? reason : 'WORKER_UNAVAILABLE'));
      }
      dispatchNext();
      scheduleIdleShutdownIfInactive();
    };

    worker.onerror = (event) => {
      handleWorkerCrash(event.message || '切片处理异常，请重试。');
    };

    worker.onmessageerror = () => {
      handleWorkerCrash('切片处理异常，请重试。');
    };

    pool.push(slot);
    return slot;
  } catch {
    workerPoolUnsupported = true;
    return null;
  }
}

function acquireIdleSlot(): PooledWorkerSlot | null {
  if (workerPoolUnsupported) return null;
  const existing = pool.find((slot) => !slot.busy);
  if (existing) return existing;
  if (pool.length < resolvePoolLimit()) {
    return createWorkerSlot();
  }
  return null;
}

function dispatchNext(): void {
  while (queue.length > 0) {
    const slot = acquireIdleSlot();
    if (!slot) {
      if (workerPoolUnsupported) {
        while (queue.length > 0) {
          const abandoned = queue.shift();
          abandoned?.reject(new Error('WORKER_UNAVAILABLE'));
        }
      }
      return;
    }

    const job = queue.shift()!;
    const taskId = nextTaskId;
    nextTaskId += 1;
    slot.busy = true;
    slot.activeTask = { taskId, resolve: job.resolve, reject: job.reject };
    clearIdleTimer();

    void (async () => {
      let prepared: PreparedWorkerSlice | null = null;
      try {
        prepared = await job.prepare();
        if (slot.activeTask?.taskId !== taskId) return;

        const request: WorkerEncodeRequest = {
          taskId,
          outputWidth: prepared.outputWidth,
          outputHeight: prepared.outputHeight,
          format: job.format,
          jpegQuality: job.jpegQuality,
          parts: prepared.parts,
        };

        const transferList = prepared.parts.map((part) => part.bitmap);
        slot.worker.postMessage(request, transferList);
        prepared = null;
      } catch (error) {
        if (slot.activeTask?.taskId !== taskId) return;
        slot.activeTask = null;
        slot.busy = false;
        job.reject(error instanceof Error ? error : new Error('切片处理异常，请重试。'));
        dispatchNext();
        scheduleIdleShutdownIfInactive();
      } finally {
        if (prepared) {
          for (const part of prepared.parts) {
            try {
              part.bitmap.close();
            } catch {
              // 已转移或已关闭时忽略
            }
          }
        }
      }
    })();
  }
}

export function encodeSliceWithWorkerPool(
  prepare: () => Promise<PreparedWorkerSlice>,
  format: ImageExportFormat,
  jpegQuality: number,
): Promise<EncodedSliceBuffer> {
  if (!isSliceWorkerSupported()) {
    return Promise.reject(new Error('WORKER_UNAVAILABLE'));
  }

  return new Promise<EncodedSliceBuffer>((resolve, reject) => {
    queue.push({
      prepare,
      format,
      jpegQuality,
      resolve,
      reject,
    });
    dispatchNext();
  });
}
