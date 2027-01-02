import { useState } from 'react';
import { Layers, Loader2, RotateCcw, Scissors, Settings, SlidersHorizontal, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NumericInput } from '@/components/ui/numeric-input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ActionTooltip } from '@/components/ui/tooltip';
import { SliceAdvancedSection } from '@/components/workbench/SliceAdvancedSection';
import { SlicePasteSection } from '@/components/workbench/SlicePasteSection';
import type { ActiveMergedBatchSummary } from '@/hooks/useWorkbenchHistoryHelpers';
import { cn } from '@/lib/cn';
import { MAX_CUSTOM_MAX_EDGE, MIN_CUSTOM_MAX_EDGE, SLICE_PRESETS } from '@/lib/slicing';
import type { ImageExportFormat, SlicePresetId } from '@/lib/types';

interface SliceConfigPanelProps {
  preset: SlicePresetId;
  customMaxEdge: number;
  imageFormat: ImageExportFormat;
  pdfPageWidthPt: number;
  pdfMarginPt: number;
  differsFromGlobalDefaults: boolean;
  currentBatchId?: string;
  currentBatchCount: number;
  activeMergedBatch: ActiveMergedBatchSummary | null;
  batchActionBusy: boolean;
  onChangePreset: (preset: SlicePresetId) => void;
  onChangeCustomMaxEdge: (value: number) => void;
  onChangeImageFormat: (format: ImageExportFormat) => void;
  onChangePdfPageWidth: (widthPt: number) => void;
  onChangePdfMargin: (marginPt: number) => void;
  onResetCuts: () => void;
  onResetCrop: () => void;
  onApplySuggestedCrop?: () => void;
  onApplyParamsToBatch?: () => Promise<void>;
  onApplyBottomTrimToBatch?: () => Promise<void>;
  onSetPinnedMergedBatch?: (batchId: string | null) => Promise<void>;
  onSaveAsGlobalDefaults: () => void;
  onOpenGlobalSettings: () => void;
  onClose?: () => void;
  className?: string;
}

export function SliceConfigPanel({
  preset,
  customMaxEdge,
  imageFormat,
  pdfPageWidthPt,
  pdfMarginPt,
  differsFromGlobalDefaults,
  currentBatchId,
  currentBatchCount,
  activeMergedBatch,
  batchActionBusy,
  onChangePreset,
  onChangeCustomMaxEdge,
  onChangeImageFormat,
  onChangePdfPageWidth,
  onChangePdfMargin,
  onResetCuts,
  onResetCrop,
  onApplySuggestedCrop,
  onApplyParamsToBatch,
  onApplyBottomTrimToBatch,
  onSetPinnedMergedBatch,
  onSaveAsGlobalDefaults,
  onOpenGlobalSettings,
  onClose,
  className,
}: SliceConfigPanelProps) {
  const [confirmBatchParams, setConfirmBatchParams] = useState(false);

  const canShowBatchActions = currentBatchCount >= 2;
  const showBottomTrimBox =
    Boolean(onApplySuggestedCrop) || (canShowBatchActions && Boolean(onApplyBottomTrimToBatch));

  async function handleConfirmBatchParams() {
    if (!onApplyParamsToBatch) return;
    await onApplyParamsToBatch();
    setConfirmBatchParams(false);
  }

  return (
    <aside
      aria-label="切片与导出参数"
      className={cn(
        'flex h-full w-[292px] shrink-0 flex-col border-l border-border bg-card',
        className,
      )}
    >
      {onClose && (
        <div className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold text-foreground">切片与导出参数</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="关闭参数面板"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-2 border-b border-border bg-muted/35 px-4 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">修改仅作用于当前长图</span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-7 px-1.5 text-xs text-muted-foreground hover:text-foreground"
            onClick={onOpenGlobalSettings}
          >
            <Settings className="h-3.5 w-3.5" />
            <span>全局默认设置</span>
          </Button>
        </div>

        {differsFromGlobalDefaults && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/25 bg-accent/50 px-2.5 py-1.5">
            <span className="text-xs text-accent-foreground">与全局默认不同</span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="h-7 border-primary/30 bg-card px-2 text-xs text-foreground hover:bg-muted"
              onClick={onSaveAsGlobalDefaults}
            >
              存为全局默认
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col overflow-y-auto">
        <section className="flex flex-col gap-3 border-b border-border p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />
              <span>AI 切片清晰度</span>
            </h2>

            <div className="flex items-center gap-1">
              <ActionTooltip label="按当前上限重新均匀切分">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="重新均匀切片"
                  onClick={onResetCuts}
                >
                  <Scissors className="h-3.5 w-3.5" />
                </Button>
              </ActionTooltip>

              <ActionTooltip label="恢复完整页面首尾裁剪">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="还原首尾裁剪"
                  onClick={onResetCrop}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              </ActionTooltip>
            </div>
          </div>

          {showBottomTrimBox && (
            <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/40 p-2.5">
              {onApplySuggestedCrop && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={onApplySuggestedCrop}
                >
                  裁掉底部留白
                </Button>
              )}

              {canShowBatchActions && onApplyBottomTrimToBatch && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={batchActionBusy}
                  onClick={() => void onApplyBottomTrimToBatch()}
                >
                  {batchActionBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  <span>同步裁掉底部留白到本批</span>
                </Button>
              )}

              <p className="text-xs leading-relaxed text-muted-foreground">
                {canShowBatchActions
                  ? '每张长图按各自留白位置裁剪，可点上方「还原首尾裁剪」撤销。'
                  : '可点上方「还原首尾裁剪」撤销'}
              </p>
            </div>
          )}

          <RadioGroup
            value={preset}
            onValueChange={(value) => onChangePreset(value as SlicePresetId)}
            aria-label="AI 切片清晰度"
            className="gap-2"
          >
            {SLICE_PRESETS.map((item) => (
              <RadioGroupItem
                key={item.id}
                value={item.id}
                variant="card"
                className="rounded-lg px-3 py-2"
              >
                <span className="text-xs font-semibold text-foreground group-data-[state=checked]:text-accent-foreground">
                  {item.label}
                </span>
                <span className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {item.description}
                </span>
              </RadioGroupItem>
            ))}
          </RadioGroup>

          {preset === 'custom' && (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-2">
              <span className="text-xs text-muted-foreground">自定义上限（px）</span>
              <NumericInput
                ariaLabel="自定义切片长边上限"
                min={MIN_CUSTOM_MAX_EDGE}
                max={MAX_CUSTOM_MAX_EDGE}
                step={64}
                value={customMaxEdge}
                onCommit={onChangeCustomMaxEdge}
                className="ml-auto w-24 text-right"
              />
            </div>
          )}

          {canShowBatchActions && onApplyParamsToBatch && (
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/35 p-2.5">
              {confirmBatchParams ? (
                <>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    将覆盖本批 {currentBatchCount} 张长图已有的参数微调，同步当前清晰度、切片格式与
                    PDF 参数，并按新清晰度重新均匀切分。
                  </p>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-8 flex-1 border border-primary/35 bg-accent text-accent-foreground hover:bg-accent/80"
                      disabled={batchActionBusy}
                      onClick={() => void handleConfirmBatchParams()}
                    >
                      {batchActionBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                      <span>确认同步</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 px-3"
                      disabled={batchActionBusy}
                      onClick={() => setConfirmBatchParams(false)}
                    >
                      取消
                    </Button>
                  </div>
                </>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={batchActionBusy}
                  onClick={() => setConfirmBatchParams(true)}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span className="tabular-nums">应用当前参数到本批（{currentBatchCount} 张）</span>
                </Button>
              )}
            </div>
          )}
        </section>

        <SliceAdvancedSection
          imageFormat={imageFormat}
          pdfPageWidthPt={pdfPageWidthPt}
          pdfMarginPt={pdfMarginPt}
          onChangeImageFormat={onChangeImageFormat}
          onChangePdfPageWidth={onChangePdfPageWidth}
          onChangePdfMargin={onChangePdfMargin}
        />

        <SlicePasteSection
          currentBatchId={currentBatchId}
          currentBatchCount={currentBatchCount}
          activeMergedBatch={activeMergedBatch}
          onSetPinnedMergedBatch={onSetPinnedMergedBatch}
        />
      </div>
    </aside>
  );
}
