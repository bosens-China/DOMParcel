import { useEffect, useState } from 'react';
import { loadImageFromUrl } from '@/lib/renderer';
import {
  DEFAULT_PREFERENCES,
  getCapture,
  listCaptureSummaries,
  loadPreferences,
  loadSlicePlan,
} from '@/lib/storage';
import type { CaptureRecord, CaptureSlicePlan, UserPreferences } from '@/lib/types';

export interface WorkbenchLoadedData {
  capture: CaptureRecord;
  imageUrl: string;
  sourceImage: HTMLImageElement;
  preferences: UserPreferences;
  savedPlan?: CaptureSlicePlan;
}

export interface UseWorkbenchCaptureResult {
  loading: boolean;
  error: string | null;
  data: WorkbenchLoadedData | null;
  reload: () => void;
}

export function useWorkbenchCapture(): UseWorkbenchCaptureResult {
  const [reloadTick, setReloadTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<WorkbenchLoadedData | null>(null);

  useEffect(() => {
    let cancelled = false;
    let allocatedUrl: string | null = null;

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams(window.location.search);
        const requestedId = params.get('id');

        const [preferences, targetRecord] = await Promise.all([
          loadPreferences().catch(() => ({ ...DEFAULT_PREFERENCES })),
          (async () => {
            if (requestedId) {
              return getCapture(requestedId);
            }
            const summaries = await listCaptureSummaries(1);
            const latest = summaries[0];
            return latest ? getCapture(latest.id) : undefined;
          })(),
        ]);

        if (cancelled) return;

        if (!targetRecord || !(targetRecord.imageBlob instanceof Blob)) {
          throw new Error('未找到对应的长截图数据，可能已被清理。请回到网页重新点击插件生成。');
        }

        const imageUrl = URL.createObjectURL(targetRecord.imageBlob);
        allocatedUrl = imageUrl;

        const [sourceImage, savedPlan] = await Promise.all([
          loadImageFromUrl(imageUrl),
          loadSlicePlan(targetRecord.id).catch(() => undefined),
        ]);

        if (cancelled) {
          URL.revokeObjectURL(imageUrl);
          allocatedUrl = null;
          return;
        }

        const normalizedCapture: CaptureRecord = {
          ...targetRecord,
          pixelWidth: sourceImage.naturalWidth || targetRecord.pixelWidth,
          pixelHeight: sourceImage.naturalHeight || targetRecord.pixelHeight,
        };

        setData({
          capture: normalizedCapture,
          imageUrl,
          sourceImage,
          preferences,
          savedPlan,
        });
      } catch (err) {
        if (allocatedUrl) {
          URL.revokeObjectURL(allocatedUrl);
          allocatedUrl = null;
        }
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '加载长截图失败，请重试。');
          setData(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
      if (allocatedUrl) {
        URL.revokeObjectURL(allocatedUrl);
        allocatedUrl = null;
      }
    };
  }, [reloadTick]);

  return {
    loading,
    error,
    data,
    reload: () => setReloadTick((tick) => tick + 1),
  };
}
