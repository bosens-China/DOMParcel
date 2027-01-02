import { useCallback, useEffect, useRef } from 'react';
import { saveSlicePlan } from '@/lib/storage';
import type { CaptureSlicePlan } from '@/lib/types';

export interface UseWorkbenchSlicePlanSyncOptions {
  captureId: string;
  hasUserEditedPlan: boolean;
  plan: CaptureSlicePlan;
  onPlanSaved?: (captureId: string) => void;
}

/**
 * 持久化当前长图的切片方案：
 * - 初次挂载且用户未真实编辑前绝不写回存储（防止覆盖历史编辑）
 * - 编辑期间 150ms 防抖落盘
 * - 切换长图、组件卸载或 pagehide 时立即同步 flush 尚未落盘的修改，避免快速切换丢编辑
 */
export function useWorkbenchSlicePlanSync({
  captureId,
  hasUserEditedPlan,
  plan,
  onPlanSaved,
}: UseWorkbenchSlicePlanSyncOptions) {
  const pendingPlanRef = useRef<CaptureSlicePlan | null>(null);
  const timerRef = useRef<number | null>(null);
  const onPlanSavedRef = useRef(onPlanSaved);

  useEffect(() => {
    onPlanSavedRef.current = onPlanSaved;
  }, [onPlanSaved]);

  const flushPendingPlan = useCallback((): Promise<void> => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingPlanRef.current;
    if (!pending) return Promise.resolve();
    pendingPlanRef.current = null;
    onPlanSavedRef.current?.(pending.captureId);
    return saveSlicePlan(pending).catch(() => undefined);
  }, []);

  const discardPendingPlan = useCallback((): void => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingPlanRef.current = null;
  }, []);

  useEffect(() => {
    if (!hasUserEditedPlan) return;

    pendingPlanRef.current = { ...plan, updatedAt: Date.now() };

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      const toSave = pendingPlanRef.current;
      if (!toSave || toSave.captureId !== captureId) return;
      pendingPlanRef.current = null;
      void saveSlicePlan(toSave)
        .then(() => {
          onPlanSavedRef.current?.(toSave.captureId);
        })
        .catch(() => undefined);
    }, 150);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [hasUserEditedPlan, captureId, plan]);

  useEffect(() => {
    const handlePageHide = () => {
      void flushPendingPlan();
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      void flushPendingPlan();
    };
  }, [captureId, flushPendingPlan]);

  return {
    flushPendingPlan,
    discardPendingPlan,
  };
}
