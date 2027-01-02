import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatRelativeTime } from '@/lib/platform';
import { CAPTURE_RETENTION_DAYS, listCaptureSummariesPage } from '@/lib/storage';
import type { CaptureSummary } from '@/lib/types';

const PAGE_SIZE = 10;

interface RecentCapturesSectionProps {
  refreshKey: number;
  onOpenRecent: (captureId: string) => void;
}

export function RecentCapturesSection({ refreshKey, onOpenRecent }: RecentCapturesSectionProps) {
  const [items, setItems] = useState<CaptureSummary[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [manualRetryKey, setManualRetryKey] = useState(0);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const requestSeqRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const offsetRef = useRef(0);
  const hasMoreRef = useRef(false);

  useEffect(() => {
    const seq = ++requestSeqRef.current;
    loadingMoreRef.current = false;

    void (async () => {
      try {
        const page = await listCaptureSummariesPage(0, PAGE_SIZE);
        if (requestSeqRef.current !== seq) return;
        setItems(page.items);
        setHasMore(page.hasMore);
        offsetRef.current = page.items.length;
        hasMoreRef.current = page.hasMore;
        setError(null);
        setLoadMoreError(null);
      } catch {
        if (requestSeqRef.current !== seq) return;
        setError('读取本地长图记录失败');
      } finally {
        if (requestSeqRef.current === seq) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    })();
  }, [refreshKey, manualRetryKey]);

  const loadNextPage = useCallback(async () => {
    if (loadingMoreRef.current || !hasMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);

    const seq = requestSeqRef.current;
    try {
      const page = await listCaptureSummariesPage(offsetRef.current, PAGE_SIZE);
      if (requestSeqRef.current !== seq) return;
      setItems((prev) => {
        const existingIds = new Set(prev.map((item) => item.id));
        const appended = page.items.filter((item) => !existingIds.has(item.id));
        return [...prev, ...appended];
      });
      offsetRef.current += page.items.length;
      hasMoreRef.current = page.hasMore;
      setHasMore(page.hasMore);
    } catch {
      if (requestSeqRef.current !== seq) return;
      setLoadMoreError('加载更多失败');
    } finally {
      if (requestSeqRef.current === seq) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    const root = scrollContainerRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel || !hasMore || loading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadNextPage();
        }
      },
      { root, rootMargin: '40px' },
    );

    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [hasMore, loading, items.length, loadNextPage]);

  function handleRetryInitial() {
    setLoading(true);
    setError(null);
    setManualRetryKey((key) => key + 1);
  }

  return (
    <section className="flex flex-col gap-2 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex shrink-0 items-center gap-1.5 font-medium">
          <Clock className="h-3.5 w-3.5" />
          <span>最近长图</span>
        </div>
        <span className="truncate text-[11px] tabular-nums">
          去输入框右键粘贴 · 保留 {CAPTURE_RETENTION_DAYS} 天
        </span>
      </div>

      {loading ? (
        <div className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
          读取中…
        </div>
      ) : error ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs text-destructive">
          <span>{error}</span>
          <Button variant="ghost" size="xs" onClick={handleRetryInitial}>
            <RefreshCw className="h-3 w-3" />
            <span>重试</span>
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
          暂无长图记录
        </div>
      ) : (
        <div ref={scrollContainerRef} className="max-h-[210px] overflow-y-auto pr-0.5">
          <ul className="flex flex-col gap-1.5">
            {items.map((item) => (
              <li key={item.id}>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenRecent(item.id)}
                  className="h-auto min-h-[44px] w-full justify-between gap-2 px-2.5 py-2 text-left font-normal hover:border-primary/60 hover:bg-card"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-xs font-medium text-foreground">
                      {item.title}
                    </span>
                    <span className="truncate text-xs text-muted-foreground tabular-nums">
                      {item.pixelWidth}×{item.pixelHeight} · {formatRelativeTime(item.capturedAt)}
                    </span>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </Button>
              </li>
            ))}
          </ul>

          <div ref={sentinelRef} className="flex items-center justify-center py-2">
            {loadingMore ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>加载中…</span>
              </span>
            ) : loadMoreError ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => void loadNextPage()}
                className="h-7 text-[11px] text-destructive hover:text-destructive"
              >
                <RefreshCw className="h-3 w-3" />
                <span>{loadMoreError}，点击重试</span>
              </Button>
            ) : !hasMore ? (
              <span className="text-[11px] text-muted-foreground/80">已显示全部</span>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
