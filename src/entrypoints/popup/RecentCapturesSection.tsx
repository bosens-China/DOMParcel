import { Clock, ExternalLink, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatRelativeTime } from '@/lib/platform';
import { CAPTURE_RETENTION_DAYS } from '@/lib/storage';
import type { CaptureSummary } from '@/lib/types';

interface RecentCapturesSectionProps {
  loading: boolean;
  error: string | null;
  items: readonly CaptureSummary[];
  onRetry: () => void;
  onOpenRecent: (captureId: string) => void;
}

export function RecentCapturesSection({
  loading,
  error,
  items,
  onRetry,
  onOpenRecent,
}: RecentCapturesSectionProps) {
  return (
    <section className="flex flex-col gap-2 border-t border-border pt-3">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5 font-medium">
          <Clock className="h-3.5 w-3.5" />
          <span>最近长图</span>
        </div>
        <span className="tabular-nums">保留 {CAPTURE_RETENTION_DAYS} 天</span>
      </div>

      {loading ? (
        <div className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
          读取中…
        </div>
      ) : error ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs text-destructive">
          <span>{error}</span>
          <Button variant="ghost" size="xs" onClick={onRetry}>
            <RefreshCw className="h-3 w-3" />
            <span>重试</span>
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
          暂无长图记录
        </div>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {items.map((item) => (
            <li key={item.id}>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenRecent(item.id)}
                className="h-auto w-full justify-between gap-2 px-2.5 py-2 text-left font-normal hover:border-primary/60 hover:bg-card"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-xs font-medium text-foreground">{item.title}</span>
                  <span className="truncate text-xs text-muted-foreground tabular-nums">
                    {item.pixelWidth}×{item.pixelHeight} · {formatRelativeTime(item.capturedAt)}
                  </span>
                </div>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
