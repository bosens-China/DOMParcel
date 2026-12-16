import { useEffect, useRef } from 'react';
import { Check, Copy, Download, Eye, EyeOff, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ActionTooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';
import { formatShortcut } from '@/lib/platform';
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
  const copyShortcut = formatShortcut('C');
  const pasteShortcut = formatShortcut('V');
  const anySliceBusy = busySliceIndex !== null;

  return (
    <div className="mx-auto max-w-5xl px-6 py-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">切片预览</span>
          <Badge variant="outline">
            已启用 {enabledCount} / {slices.length}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          单张切片按{' '}
          <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">{copyShortcut}</kbd>{' '}
          复制后按{' '}
          <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
            {pasteShortcut}
          </kbd>{' '}
          粘贴；全部切片或 PDF 可在 AI 对话页右键或按快捷键一键粘贴，或点右上角「导出」
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {slices.map((slice) => {
          const isSelected = activeSliceIndex === slice.index;
          const isCopied = copiedIndexes.has(slice.index);
          const isBusy = busySliceIndex === slice.index;
          const isAiClear = isSliceAiClear(slice, pixelWidth, resolvedMaxEdge);

          return (
            <Card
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
                'flex cursor-pointer flex-col overflow-hidden transition-all focus-visible:outline-2 focus-visible:outline-ring',
                isSelected && 'ring-2 ring-primary',
                !slice.enabled && 'opacity-55',
              )}
            >
              <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="text-xs font-semibold">#{slice.index + 1}</span>
                  <Badge variant={isAiClear ? 'success' : 'warning'}>
                    {isAiClear ? 'AI 高清' : '高度过长'}
                  </Badge>
                  <span className="truncate text-[11px] text-muted-foreground">
                    {slice.outputWidth}×{slice.outputHeight}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <ActionTooltip label={slice.enabled ? '导出时跳过此切片' : '恢复启用此切片'}>
                    <Button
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

              <div className="flex flex-1 items-start justify-center bg-muted/40 p-2">
                <div className="w-full overflow-hidden rounded-md bg-white shadow-2xs ring-1 ring-border">
                  <SliceThumbnail
                    tiles={tiles}
                    pixelWidth={pixelWidth}
                    pixelHeight={pixelHeight}
                    slice={slice}
                  />
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
