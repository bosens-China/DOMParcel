import { useRef, useState } from 'react';
import { GripHorizontal, Plus, Scissors, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { LoadedCaptureTile } from '@/lib/renderer';
import { MIN_SLICE_HEIGHT_PX } from '@/lib/slicing';
import type { CaptureRecord, SliceSegment } from '@/lib/types';

type DragTarget =
  { kind: 'crop-top' } | { kind: 'crop-bottom' } | { kind: 'cut'; cutIndex: number };

interface CanvasStageProps {
  capture: CaptureRecord;
  tiles: readonly LoadedCaptureTile[];
  cropTop: number;
  cropBottom: number;
  cutPoints: readonly number[];
  slices: readonly SliceSegment[];
  zoomPercent: number | 'fit';
  activeSliceIndex: number | null;
  onChangeCrop: (nextTop: number, nextBottom: number) => void;
  onMoveCut: (cutIndex: number, nextY: number) => void;
  onInsertCut: (targetY: number) => void;
  onRemoveCut: (cutIndex: number) => void;
  onSelectSlice: (sliceIndex: number) => void;
}

export function CanvasStage({
  capture,
  tiles,
  cropTop,
  cropBottom,
  cutPoints,
  slices,
  zoomPercent,
  activeSliceIndex,
  onChangeCrop,
  onMoveCut,
  onInsertCut,
  onRemoveCut,
  onSelectSlice,
}: CanvasStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);

  const totalHeight = Math.max(1, capture.pixelHeight);

  function clientYToImageY(clientY: number): number {
    const el = stageRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return 0;
    const ratio = (clientY - rect.top) / rect.height;
    return Math.round(Math.max(0, Math.min(totalHeight, ratio * totalHeight)));
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>, target: DragTarget) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragTarget(target);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragTarget) return;
    event.preventDefault();
    const y = clientYToImageY(event.clientY);

    if (dragTarget.kind === 'crop-top') {
      onChangeCrop(y, cropBottom);
      return;
    }
    if (dragTarget.kind === 'crop-bottom') {
      onChangeCrop(cropTop, y);
      return;
    }
    onMoveCut(dragTarget.cutIndex, y);
  }

  function handlePointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragTarget) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragTarget(null);
  }

  const toPercent = (px: number) => `${(px / totalHeight) * 100}%`;

  const containerStyle =
    zoomPercent === 'fit'
      ? { width: '100%', maxWidth: `${Math.min(capture.cssWidth, 960)}px` }
      : { width: `${Math.max(240, Math.round((capture.cssWidth * zoomPercent) / 100))}px` };

  return (
    <div className="flex min-h-full w-full justify-center px-6 py-8">
      <div
        ref={stageRef}
        style={containerStyle}
        className="relative select-none overflow-visible rounded-lg bg-white shadow-lg ring-1 ring-border"
      >
        <div className="overflow-hidden rounded-lg leading-none">
          {tiles.map((tile) => (
            <img
              key={tile.index}
              src={tile.url}
              alt={tile.index === 0 ? capture.title : ''}
              width={tile.width}
              height={tile.height}
              draggable={false}
              className="block h-auto w-full"
            />
          ))}
        </div>

        {cropTop > 0 && (
          <div
            style={{ top: 0, height: toPercent(cropTop) }}
            className="pointer-events-none absolute inset-x-0 rounded-t-lg bg-zinc-950/60"
          />
        )}

        {cropBottom < totalHeight && (
          <div
            style={{ top: toPercent(cropBottom), bottom: 0 }}
            className="pointer-events-none absolute inset-x-0 rounded-b-lg bg-zinc-950/60"
          />
        )}

        {slices.map((slice) => {
          const isSelected = activeSliceIndex === slice.index;
          const canSplit = slice.sourceHeight >= MIN_SLICE_HEIGHT_PX * 2;
          const midY = Math.round((slice.yStart + slice.yEnd) / 2);

          return (
            <div
              key={slice.index}
              role="button"
              tabIndex={0}
              aria-label={`选择切片 #${slice.index + 1}`}
              style={{
                top: toPercent(slice.yStart),
                height: toPercent(slice.sourceHeight),
              }}
              onClick={() => onSelectSlice(slice.index)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelectSlice(slice.index);
                }
              }}
              className={cn(
                'group absolute inset-x-0 transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                !slice.enabled && 'bg-zinc-950/55',
                isSelected && slice.enabled && 'ring-2 ring-inset ring-primary/75',
              )}
            >
              <div className="pointer-events-none sticky top-3 z-10 flex items-start justify-between p-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold shadow-sm backdrop-blur-xs',
                    slice.enabled
                      ? 'bg-zinc-900/80 text-white'
                      : 'bg-zinc-700/85 text-zinc-300 line-through',
                  )}
                >
                  <span>#{slice.index + 1}</span>
                  <span className="font-normal text-zinc-300">
                    {slice.outputWidth}×{slice.outputHeight}
                  </span>
                </span>
              </div>

              {canSplit && (
                <button
                  type="button"
                  title="在此切片中点增加一条切割线"
                  onClick={(e) => {
                    e.stopPropagation();
                    onInsertCut(midY);
                  }}
                  className="absolute right-3 top-1/2 z-10 flex -translate-y-1/2 cursor-pointer items-center gap-1 rounded-full bg-card/95 px-2.5 py-1 text-[11px] font-medium text-foreground opacity-0 shadow-md ring-1 ring-border transition group-hover:opacity-100 focus-visible:opacity-100 hover:bg-primary hover:text-primary-foreground hover:ring-primary"
                >
                  <Plus className="h-3 w-3" />
                  <span>切一刀</span>
                </button>
              )}
            </div>
          );
        })}

        <div
          style={{ top: toPercent(cropTop) }}
          onPointerDown={(e) => handlePointerDown(e, { kind: 'crop-top' })}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onLostPointerCapture={() => setDragTarget(null)}
          className="absolute inset-x-0 z-20 -translate-y-1/2 cursor-ns-resize py-2"
        >
          <div className="relative h-0.5 w-full bg-emerald-500 shadow-xs">
            <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-0.5 text-[11px] font-semibold text-white shadow-md">
              <GripHorizontal className="h-3.5 w-3.5" />
              <span>顶部裁剪 · {cropTop}px</span>
            </div>
          </div>
        </div>

        <div
          style={{ top: toPercent(cropBottom) }}
          onPointerDown={(e) => handlePointerDown(e, { kind: 'crop-bottom' })}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onLostPointerCapture={() => setDragTarget(null)}
          className="absolute inset-x-0 z-20 -translate-y-1/2 cursor-ns-resize py-2"
        >
          <div className="relative h-0.5 w-full bg-emerald-500 shadow-xs">
            <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-0.5 text-[11px] font-semibold text-white shadow-md">
              <GripHorizontal className="h-3.5 w-3.5" />
              <span>底部裁剪 · {cropBottom}px</span>
            </div>
          </div>
        </div>

        {cutPoints.map((cutY, cutIndex) => {
          const isDraggingThis = dragTarget?.kind === 'cut' && dragTarget.cutIndex === cutIndex;

          return (
            <div
              key={cutIndex}
              style={{ top: toPercent(cutY) }}
              onPointerDown={(e) => handlePointerDown(e, { kind: 'cut', cutIndex })}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              onLostPointerCapture={() => setDragTarget(null)}
              className="absolute inset-x-0 z-30 -translate-y-1/2 cursor-ns-resize py-2.5"
            >
              <div
                className={cn(
                  'relative h-0.5 w-full border-t-2 border-dashed transition-colors',
                  isDraggingThis ? 'border-indigo-400' : 'border-primary',
                )}
              >
                <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-medium text-primary-foreground shadow-md">
                  <Scissors className="h-3 w-3" />
                  <span>
                    切线 {cutIndex + 1} · {cutY}px
                  </span>
                  <button
                    type="button"
                    aria-label={`移除第 ${cutIndex + 1} 条切割线`}
                    title="移除这条切割线（合并上下切片）"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveCut(cutIndex);
                    }}
                    className="ml-0.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full hover:bg-white/25"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
