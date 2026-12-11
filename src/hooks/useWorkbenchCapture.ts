import { useEffect, useState } from 'react';
import { loadCaptureTiles, type LoadedCaptureTile } from '@/lib/renderer';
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
  tiles: LoadedCaptureTile[];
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
    let allocatedUrls: string[] = [];

    function revokeUrls(urls: readonly string[]) {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
    }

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

        if (!targetRecord || targetRecord.tiles.length === 0) {
          throw new Error('未找到对应的长图数据，可能已被清理。请回到网页重新点击插件生成。');
        }

        const [decoded, savedPlan] = await Promise.all([
          loadCaptureTiles(targetRecord.tiles),
          loadSlicePlan(targetRecord.id).catch(() => undefined),
        ]);

        if (cancelled) {
          revokeUrls(decoded.urls);
          return;
        }

        allocatedUrls = decoded.urls;

        const normalizedCapture: CaptureRecord = {
          ...targetRecord,
          pixelWidth: decoded.pixelWidth || targetRecord.pixelWidth,
          pixelHeight: decoded.pixelHeight || targetRecord.pixelHeight,
        };

        setData({
          capture: normalizedCapture,
          tiles: decoded.loadedTiles,
          preferences,
          savedPlan,
        });
      } catch (err) {
        if (allocatedUrls.length > 0) {
          revokeUrls(allocatedUrls);
          allocatedUrls = [];
        }
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '加载长图失败，请重试。');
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
      if (allocatedUrls.length > 0) {
        revokeUrls(allocatedUrls);
        allocatedUrls = [];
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
