import { useEffect, useRef, useState } from 'react';
import { loadCaptureTiles, type LoadedCaptureTile } from '@/lib/renderer';
import { DEFAULT_PREFERENCES, getCapture, loadPreferences, loadSlicePlan } from '@/lib/storage';
import type { CaptureRecord, CaptureSlicePlan, UserPreferences } from '@/lib/types';

export interface WorkbenchLoadedData {
  capture: CaptureRecord;
  tiles: LoadedCaptureTile[];
  preferences: UserPreferences;
  savedPlan?: CaptureSlicePlan;
}

export interface UseWorkbenchCaptureResult {
  loading: boolean;
  switching: boolean;
  error: string | null;
  notFound: boolean;
  data: WorkbenchLoadedData | null;
  reload: () => void;
}

function revokeObjectUrls(urls: readonly string[]): void {
  for (const url of urls) {
    URL.revokeObjectURL(url);
  }
}

export function useWorkbenchCapture(captureId: string | null): UseWorkbenchCaptureResult {
  const [reloadTick, setReloadTick] = useState(0);
  const [prevCaptureId, setPrevCaptureId] = useState(captureId);
  const [loading, setLoading] = useState(captureId !== null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [data, setData] = useState<WorkbenchLoadedData | null>(null);

  if (prevCaptureId !== captureId) {
    setPrevCaptureId(captureId);
    if (!captureId) {
      setData(null);
      setError(null);
      setNotFound(false);
      setLoading(false);
    } else {
      setLoading(true);
      setError(null);
      setNotFound(false);
    }
  }

  const activeUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      if (activeUrlsRef.current.length > 0) {
        revokeObjectUrls(activeUrlsRef.current);
        activeUrlsRef.current = [];
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    function replaceActiveUrls(nextUrls: string[]) {
      const previous = activeUrlsRef.current;
      activeUrlsRef.current = nextUrls;
      if (previous.length > 0) {
        revokeObjectUrls(previous);
      }
    }

    if (!captureId) {
      replaceActiveUrls([]);
      return;
    }

    const targetId = captureId;

    async function load() {
      try {
        const [preferences, targetRecord] = await Promise.all([
          loadPreferences().catch(() => ({ ...DEFAULT_PREFERENCES })),
          getCapture(targetId),
        ]);

        if (cancelled) return;

        if (!targetRecord || targetRecord.tiles.length === 0) {
          replaceActiveUrls([]);
          setData(null);
          setNotFound(true);
          setError(null);
          return;
        }

        const [decoded, savedPlan] = await Promise.all([
          loadCaptureTiles(targetRecord.tiles),
          loadSlicePlan(targetRecord.id).catch(() => undefined),
        ]);

        if (cancelled) {
          revokeObjectUrls(decoded.urls);
          return;
        }

        const normalizedCapture: CaptureRecord = {
          ...targetRecord,
          pixelWidth: decoded.pixelWidth || targetRecord.pixelWidth,
          pixelHeight: decoded.pixelHeight || targetRecord.pixelHeight,
        };

        replaceActiveUrls(decoded.urls);
        setData({
          capture: normalizedCapture,
          tiles: decoded.loadedTiles,
          preferences,
          savedPlan,
        });
        setNotFound(false);
      } catch (err) {
        if (!cancelled) {
          replaceActiveUrls([]);
          setData(null);
          setNotFound(false);
          setError(err instanceof Error ? err.message : '加载长图失败，请重试。');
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
    };
  }, [captureId, reloadTick]);

  const switching = loading && data !== null && data.capture.id !== captureId;

  return {
    loading,
    switching,
    error,
    notFound,
    data,
    reload: () => {
      setLoading(true);
      setError(null);
      setNotFound(false);
      setReloadTick((tick) => tick + 1);
    },
  };
}
