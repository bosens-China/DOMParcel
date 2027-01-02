import { useEffect, useMemo, useRef } from 'react';
import { Layers, Loader2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  BatchErrorRow,
  BatchPendingRow,
  CaptureHistoryRow,
  formatCaptureSubtitle,
} from '@/components/workbench/CaptureListItem';
import { shouldPinBatchSection } from '@/hooks/useWorkbenchHistoryHelpers';
import { cn } from '@/lib/cn';
import type { BatchCaptureItem, BatchCaptureState, CaptureSummary } from '@/lib/types';

export interface CaptureListSidebarProps {
  batchState: BatchCaptureState;
  batchSummaries: ReadonlyMap<string, CaptureSummary>;
  historyItems: readonly CaptureSummary[];
  historyHasMore: boolean;
  historyLoadingMore: boolean;
  selectedCaptureId: string | null;
  editedIds: ReadonlySet<string>;
  activeMergedBatchId: string | null;
  batchCounts: ReadonlyMap<string, number>;
  onSelectCapture: (captureId: string) => void;
  onDeleteCapture: (captureId: string) => Promise<void>;
  onRetryBatchItem: (batchIndex: number) => Promise<void>;
  onDismissBatchItem: (batchIndex: number) => Promise<void>;
  onLoadMoreHistory: () => Promise<void>;
  onClose?: () => void;
  className?: string;
}

type HistoryDisplayBlock =
  | { kind: 'single'; item: CaptureSummary }
  | {
      kind: 'batch';
      batchId: string;
      createdAt: number;
      items: CaptureSummary[];
      totalCount: number;
    };

function formatBatchHeaderTime(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function groupHistoryItems(
  items: readonly CaptureSummary[],
  batchCounts: ReadonlyMap<string, number>,
): HistoryDisplayBlock[] {
  const blocks: HistoryDisplayBlock[] = [];
  let i = 0;

  while (i < items.length) {
    const current = items[i]!;
    if (!current.batchId) {
      blocks.push({ kind: 'single', item: current });
      i += 1;
      continue;
    }

    const run: CaptureSummary[] = [current];
    let j = i + 1;
    while (j < items.length && items[j]!.batchId === current.batchId) {
      run.push(items[j]!);
      j += 1;
    }

    const totalCount = Math.max(run.length, batchCounts.get(current.batchId) ?? run.length);
    if (totalCount >= 2) {
      blocks.push({
        kind: 'batch',
        batchId: current.batchId,
        createdAt: current.batchCreatedAt ?? current.capturedAt,
        items: run,
        totalCount,
      });
    } else {
      blocks.push({ kind: 'single', item: current });
    }
    i = j;
  }

  return blocks;
}

function isBatchItemDisplayable(
  item: BatchCaptureItem,
  batchSummaries: ReadonlyMap<string, CaptureSummary>,
  batchIsRunning: boolean,
): boolean {
  if (item.status !== 'done') return true;
  if (!item.captureId) return false;
  if (batchSummaries.has(item.captureId)) return true;
  return batchIsRunning;
}

export function CaptureListSidebar({
  batchState,
  batchSummaries,
  historyItems,
  historyHasMore,
  historyLoadingMore,
  selectedCaptureId,
  editedIds,
  activeMergedBatchId,
  batchCounts,
  onSelectCapture,
  onDeleteCapture,
  onRetryBatchItem,
  onDismissBatchItem,
  onLoadMoreHistory,
  onClose,
  className,
}: CaptureListSidebarProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const visibleBatchItems = useMemo(() => {
    if (!shouldPinBatchSection(batchState, historyItems)) return [];
    const batchIsRunning = batchState.status === 'running';
    return [...batchState.items]
      .filter((item) => isBatchItemDisplayable(item, batchSummaries, batchIsRunning))
      .sort((a, b) => a.batchIndex - b.batchIndex);
  }, [batchState, historyItems, batchSummaries]);

  const activeBatchCaptureIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of visibleBatchItems) {
      if (item.status === 'done' && item.captureId) {
        ids.add(item.captureId);
      }
    }
    return ids;
  }, [visibleBatchItems]);

  const dedupedHistoryItems = useMemo(
    () => historyItems.filter((item) => !activeBatchCaptureIds.has(item.id)),
    [historyItems, activeBatchCaptureIds],
  );

  const historyBlocks = useMemo(
    () => groupHistoryItems(dedupedHistoryItems, batchCounts),
    [dedupedHistoryItems, batchCounts],
  );

  const batchDoneCount = visibleBatchItems.filter((item) => item.status === 'done').length;
  const hasBatchSection = visibleBatchItems.length > 0;
  const isTopBatchActiveMerged =
    Boolean(batchState.batchId) && batchState.batchId === activeMergedBatchId;
  const isCompletelyEmpty = !hasBatchSection && dedupedHistoryItems.length === 0 && !historyHasMore;

  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollContainerRef.current;
    if (!sentinel || !root || !historyHasMore || historyLoadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void onLoadMoreHistory();
        }
      },
      { root, rootMargin: '120px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [historyHasMore, historyLoadingMore, onLoadMoreHistory, dedupedHistoryItems.length]);

  return (
    <aside
      aria-label="长图列表"
      className={cn(
        'flex h-full w-[248px] shrink-0 flex-col border-r border-border bg-card',
        className,
      )}
    >
      <div className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border px-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <Layers className="h-4 w-4 shrink-0 text-primary" />
          <span className="truncate text-sm font-semibold text-foreground">长图列表</span>
        </div>

        {onClose && (
          <Button type="button" variant="ghost" size="icon" aria-label="关闭列表" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div
        ref={scrollContainerRef}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2.5"
      >
        {hasBatchSection && (
          <section className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-1.5 px-1.5 py-0.5">
              <span className="truncate text-xs font-semibold tabular-nums text-foreground">
                本批 · {batchDoneCount}/{visibleBatchItems.length} 完成
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                {isTopBatchActiveMerged && <Badge variant="default">右键 PDF</Badge>}
                {batchState.status === 'running' && (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              {visibleBatchItems.map((item) => {
                if (item.status === 'done' && item.captureId) {
                  const summary = batchSummaries.get(item.captureId);
                  return (
                    <CaptureHistoryRow
                      key={`batch-${item.batchIndex}-${item.captureId}`}
                      captureId={item.captureId}
                      title={summary?.title || item.title}
                      subtitle={formatCaptureSubtitle(summary)}
                      isSelected={selectedCaptureId === item.captureId}
                      isEdited={editedIds.has(item.captureId)}
                      onSelect={onSelectCapture}
                      onDelete={onDeleteCapture}
                    />
                  );
                }
                if (item.status === 'error') {
                  return (
                    <BatchErrorRow
                      key={`batch-err-${item.batchIndex}`}
                      item={item}
                      onRetry={onRetryBatchItem}
                      onDismiss={onDismissBatchItem}
                    />
                  );
                }
                return <BatchPendingRow key={`batch-pending-${item.batchIndex}`} item={item} />;
              })}
            </div>
          </section>
        )}

        {hasBatchSection && (dedupedHistoryItems.length > 0 || historyHasMore) && (
          <div className="border-t border-border" />
        )}

        {(dedupedHistoryItems.length > 0 || historyHasMore) && (
          <section className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 px-1.5 py-0.5">
              <span className="text-xs font-semibold text-muted-foreground">历史记录</span>
            </div>

            <div className="flex flex-col gap-1.5">
              {historyBlocks.map((block) => {
                if (block.kind === 'single') {
                  const summary = block.item;
                  return (
                    <CaptureHistoryRow
                      key={summary.id}
                      captureId={summary.id}
                      title={summary.title}
                      subtitle={formatCaptureSubtitle(summary)}
                      isSelected={selectedCaptureId === summary.id}
                      isEdited={editedIds.has(summary.id)}
                      onSelect={onSelectCapture}
                      onDelete={onDeleteCapture}
                    />
                  );
                }

                const isActiveMerged = block.batchId === activeMergedBatchId;
                return (
                  <div
                    key={`hist-batch-${block.batchId}`}
                    className="flex flex-col gap-1 rounded-lg border border-border/70 bg-muted/25 p-1"
                  >
                    <div className="flex items-center justify-between gap-1.5 px-1.5 py-0.5">
                      <span className="truncate text-[11px] font-medium tabular-nums text-muted-foreground">
                        批次 · {formatBatchHeaderTime(block.createdAt)} ·{' '}
                        {block.items.length < block.totalCount
                          ? `${block.items.length}/${block.totalCount}`
                          : block.totalCount}{' '}
                        张
                      </span>
                      {isActiveMerged && (
                        <Badge variant="default" className="shrink-0">
                          右键 PDF
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-col gap-0.5">
                      {block.items.map((summary) => (
                        <CaptureHistoryRow
                          key={summary.id}
                          captureId={summary.id}
                          title={summary.title}
                          subtitle={formatCaptureSubtitle(summary)}
                          isSelected={selectedCaptureId === summary.id}
                          isEdited={editedIds.has(summary.id)}
                          onSelect={onSelectCapture}
                          onDelete={onDeleteCapture}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {historyHasMore && (
              <div ref={sentinelRef} className="flex items-center justify-center py-2">
                {historyLoadingMore ? (
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>加载更多…</span>
                  </span>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs text-muted-foreground"
                    onClick={() => void onLoadMoreHistory()}
                  >
                    加载更多
                  </Button>
                )}
              </div>
            )}
          </section>
        )}

        {isCompletelyEmpty && (
          <div className="flex flex-1 flex-col items-center justify-center gap-1.5 px-3 py-8 text-center">
            <p className="text-xs font-medium text-foreground">暂无长图记录</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              回到任意网页点击扩展图标即可生成长图
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
