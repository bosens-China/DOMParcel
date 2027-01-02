import { AlertCircle, Camera, Layers, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ShortcutKeyButton } from '@/components/ui/shortcut-key-button';
import type { ExtensionShortcuts } from '@/hooks/useExtensionShortcuts';
import type { BatchCaptureState } from '@/lib/types';
import { BatchProgressCard } from './BatchProgressCard';

interface CaptureActionSectionProps {
  batchState: BatchCaptureState;
  capturing: boolean;
  detailedProgress: string | null;
  activeTabCapturable: boolean;
  capturableTabCount: number;
  errorMessage: string | null;
  shortcuts: ExtensionShortcuts;
  onCapture: () => void;
  onOpenBatchPicker: () => void;
  onOpenWorkbench: () => void;
  onOpenShortcutsSettings: () => void;
}

export function CaptureActionSection({
  batchState,
  capturing,
  detailedProgress,
  activeTabCapturable,
  capturableTabCount,
  errorMessage,
  shortcuts,
  onCapture,
  onOpenBatchPicker,
  onOpenWorkbench,
  onOpenShortcutsSettings,
}: CaptureActionSectionProps) {
  const isBatchRunning = batchState.status === 'running';
  const batchAllFailed =
    batchState.status === 'done' &&
    batchState.items.length > 0 &&
    batchState.items.every((item) => item.status === 'error');
  const canBatchCapture = capturableTabCount >= 2;

  return (
    <section className="flex flex-col gap-2.5">
      {isBatchRunning ? (
        <BatchProgressCard batchState={batchState} onOpenWorkbench={onOpenWorkbench} />
      ) : (
        <>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {!activeTabCapturable
              ? canBatchCapture
                ? '当前页暂不支持生成长图，可直接批量生成窗口内其余网页。'
                : '当前页受浏览器限制，无法生成长图，请切换到普通网页。'
              : '先滑完网页确保图片加载，再一键生成完整长图。'}
          </p>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              disabled={capturing || !activeTabCapturable}
              onClick={onCapture}
              className="flex-1"
            >
              {capturing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>生成中…</span>
                </>
              ) : (
                <>
                  <Camera className="h-3.5 w-3.5" />
                  <span>生成长图</span>
                </>
              )}
            </Button>

            {shortcuts.loaded ? (
              <ShortcutKeyButton
                size="sm"
                assigned={shortcuts.capture.assigned}
                shortcutKey={shortcuts.capture.key ?? undefined}
                unassignedLabel="去绑定"
                tooltip={
                  shortcuts.capture.assigned
                    ? `快捷键 ${shortcuts.capture.key}（点击前往修改）`
                    : '浏览器未自动分配快捷键，点击前往绑定'
                }
                aria-label={
                  shortcuts.capture.assigned
                    ? `修改生成长图快捷键（当前 ${shortcuts.capture.key}）`
                    : '前往浏览器绑定生成长图快捷键'
                }
                onClick={onOpenShortcutsSettings}
              />
            ) : (
              <div
                aria-hidden="true"
                className="h-8 w-16 shrink-0 rounded-lg border border-border/60 bg-muted/40"
              />
            )}
          </div>

          {detailedProgress && (
            <p className="truncate text-xs text-muted-foreground">{detailedProgress}</p>
          )}

          {canBatchCapture && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={capturing}
              onClick={onOpenBatchPicker}
              className="w-full tabular-nums"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>批量生成（{capturableTabCount} 个网页）</span>
            </Button>
          )}
        </>
      )}

      {batchAllFailed && (
        <div className="flex items-start justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs text-destructive">
          <div className="flex min-w-0 items-start gap-2">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>批量生成失败（0/{batchState.items.length}），可打开工作台或重试</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onOpenWorkbench}
            className="h-6 shrink-0 px-1.5 text-xs text-destructive hover:bg-destructive/15 hover:text-destructive"
          >
            打开工作台
          </Button>
        </div>
      )}

      {errorMessage && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs text-destructive">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}
    </section>
  );
}
