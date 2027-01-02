import { useEffect, useRef } from 'react';
import { Check, Copy, Download, Eye, EyeOff, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ActionTooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';
import { drawPlannedSegmentsToContext, type LoadedCaptureTile } from '@/lib/renderer';
import { isSliceAiClear } from '@/lib/slicing';
import { planTileSliceDraws } from '@/lib/tile-layout';
import type { SliceSegment } from '@/lib/types';

interface SliceThumbnailProps {
  tiles: readonly LoadedCaptureTile[];
  pixelWidth: number;
  pixelHeight: number;
  slice: SliceSegment;
}

function SliceThumbnail({ tiles, pixelWidth, pixelHeight, slice }: SliceThumbnailProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const previewWidth = Math.min(480, Math.max(1, pixelWidth));
    const maxEdge = Math.min(
      1440,
      Math.max(
        previewWidth,
        Math.round(slice.sourceHeight * (previewWidth / Math.max(1, pixelWidth))),
      ),
    );
    const plan = planTileSliceDraws(
      tiles,
      pixelWidth,
      pixelHeight,
      slice.yStart,
      slice.yEnd,
      maxEdge,
    );

    canvas.width = plan.outputWidth;
    canvas.height = plan.outputHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawPlannedSegmentsToContext(ctx, tiles, plan);

    return () => {
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [tiles, pixelWidth, pixelHeight, slice.yStart, slice.yEnd, slice.sourceHeight]);

  return (
    <canvas ref={canvasRef} className="block max-h-[360px] w-full object-contain object-top" />
  );
}

interface SlicePreviewGridProps {
  tiles: readonly LoadedCaptureTile[];
  pixelWidth: number;
  pixelHeight: number;
  slices: readonly SliceSegment[];
  resolvedMaxEdge: number | null;
  activeSliceIndex: number | null;
  copiedIndexes: ReadonlySet<number>;
  busySliceIndex: number | null;
  onSelectSlice: (index: number) => void;
  onToggleSliceEnabled: (index: number) => void;
  onCopySlice: (slice: SliceSegment) => void;
  onDownloadSlice: (slice: SliceSegment) => void;
}

export function SlicePreviewGrid({
  tiles,
  pixelWidth,
  pixelHeight,
  slices,
  resolvedMaxEdge,
  activeSliceIndex,
  copiedIndexes,
  busySliceIndex,
  onSelectSlice,
  onToggleSliceEnabled,
  onCopySlice,
  onDownloadSlice,
}: SlicePreviewGridProps) {
  const enabledCount = slices.filter((item) => item.enabled).length;
  const anySliceBusy = busySliceIndex !== null;

  return (
    <div className="@container min-h-full w-full">
      <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-sm font-semibold text-foreground">切片预览</h2>
            <span className="text-xs tabular-nums text-muted-foreground">
              已启用 {enabledCount} / {slices.length} 张
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            点击卡片选中切片，右上角按钮可跳过、复制或下载单张切片。
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 @[600px]:grid-cols-2 @[920px]:grid-cols-3">
          {slices.map((slice) => {
            const isSelected = activeSliceIndex === slice.index;
            const isCopied = copiedIndexes.has(slice.index);
            const isBusy = busySliceIndex === slice.index;
            const isAiClear = isSliceAiClear(slice, pixelWidth, resolvedMaxEdge);

            return (
              <div
                key={slice.index}
                role="button"
                tabIndex={0}
                aria-label={`选择切片 #${slice.index + 1}`}
                onClick={() => onSelectSlice(slice.index)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectSlice(slice.index);
                  }
                }}
                className={cn(
                  'flex cursor-pointer flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xs transition-[border-color,box-shadow,opacity] focus-visible:outline-2 focus-visible:outline-ring',
                  isSelected && 'border-primary ring-2 ring-primary/40',
                  !slice.enabled && 'opacity-55',
                )}
              >
                <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={cn(
                        'text-xs font-semibold tabular-nums',
                        !slice.enabled && 'text-muted-foreground line-through',
                      )}
                    >
                      #{slice.index + 1}
                    </span>
                    {!isAiClear && <Badge variant="warning">高度过长</Badge>}
                    <span className="truncate text-xs tabular-nums text-muted-foreground">
                      {slice.outputWidth}×{slice.outputHeight}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <ActionTooltip
                      label={slice.enabled ? '导出与粘贴时跳过此切片' : '恢复启用此切片'}
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={slice.enabled ? '跳过切片' : '启用切片'}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSliceEnabled(slice.index);
                        }}
                      >
                        {slice.enabled ? (
                          <Eye className="h-3.5 w-3.5" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </ActionTooltip>

                    <ActionTooltip
                      label={isCopied ? '已复制（再次点击重新复制）' : '复制 PNG 到剪贴板'}
                    >
                      <Button
                        type="button"
                        variant={isCopied ? 'success' : 'secondary'}
                        size="icon-sm"
                        disabled={anySliceBusy}
                        aria-label="复制切片"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCopySlice(slice);
                        }}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : isCopied ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </ActionTooltip>

                    <ActionTooltip label="下载此切片">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={anySliceBusy}
                        aria-label="下载切片"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDownloadSlice(slice);
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                    </ActionTooltip>
                  </div>
                </div>

                <div className="flex flex-1 items-start justify-center bg-canvas-ground/60 p-2.5">
                  <div className="w-full overflow-hidden rounded-md bg-white shadow-xs">
                    <SliceThumbnail
                      tiles={tiles}
                      pixelWidth={pixelWidth}
                      pixelHeight={pixelHeight}
                      slice={slice}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
