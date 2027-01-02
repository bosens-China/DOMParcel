import { afterEach, expect, it, vi } from 'vitest';
import type { PreparedWorkerSlice } from './slice-worker-pool';

vi.mock('./slice-encode.worker.ts?worker&url', () => ({
  default: '/assets/slice-encode.worker.js',
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('rejects a job when its worker crashes during preparation and drains queued jobs without respawning', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('location', new URL('chrome-extension://abc/workbench.html'));
  const { encodeSliceWithWorkerPool } = await import('./slice-worker-pool');
  let spawnCount = 0;
  const worker = {
    onerror: (_event: { message: string }) => {},
    postMessage: vi.fn(),
    terminate: vi.fn(),
  };
  vi.stubGlobal('Worker', function () {
    spawnCount += 1;
    return worker;
  });
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('createImageBitmap', vi.fn());
  vi.stubGlobal('navigator', { hardwareConcurrency: 1 });

  const { promise, resolve } = Promise.withResolvers<PreparedWorkerSlice>();
  const first = encodeSliceWithWorkerPool(() => promise, 'png', 0.92);
  const second = encodeSliceWithWorkerPool(() => promise, 'png', 0.92);
  const firstReject = expect(first).rejects.toThrow('WORKER_UNAVAILABLE');
  const secondReject = expect(second).rejects.toThrow('WORKER_UNAVAILABLE');
  worker.onerror({ message: 'Worker module failed to load' });
  await Promise.all([firstReject, secondReject]);

  const close = vi.fn();
  resolve({
    outputWidth: 2,
    outputHeight: 2,
    parts: [{ bitmap: { close } as unknown as ImageBitmap, destY: 0, destHeight: 2 }],
  });
  await promise;

  expect(spawnCount).toBe(1);
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(worker.postMessage).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();
});
