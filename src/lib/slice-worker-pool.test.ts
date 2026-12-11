import { afterEach, expect, it, vi } from 'vitest';
import { encodeSliceWithWorkerPool, type PreparedWorkerSlice } from './slice-worker-pool';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('rejects a job when its worker crashes during preparation and releases the prepared bitmap', async () => {
  vi.useFakeTimers();
  const worker = {
    onerror: (_event: { message: string }) => {},
    postMessage: vi.fn(),
    terminate: vi.fn(),
  };
  vi.stubGlobal('Worker', function () {
    return worker;
  });
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('createImageBitmap', vi.fn());

  const { promise, resolve } = Promise.withResolvers<PreparedWorkerSlice>();
  const result = encodeSliceWithWorkerPool(() => promise, 'png', 0.92);
  const rejection = expect(result).rejects.toThrow('WORKER_UNAVAILABLE');
  worker.onerror({ message: 'Worker module failed to load' });
  await rejection;

  const close = vi.fn();
  resolve({
    outputWidth: 2,
    outputHeight: 2,
    parts: [{ bitmap: { close } as unknown as ImageBitmap, destY: 0, destHeight: 2 }],
  });
  await promise;

  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(worker.postMessage).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();
});
