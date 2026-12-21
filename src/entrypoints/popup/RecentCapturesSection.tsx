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
    <section>
      <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5 font-medium">
          <Clock className="h-3.5 w-3.5" />
          <span>最近截图</span>
        </div>
        <span className="text-[11px]">保留 {CAPTURE_RETENTION_DAYS} 天</span>
      </div>

      {loading ? (
        <div className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
          读取中...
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
          暂无缓存截图
        </div>
      ) : (
        <ul className="space-y-1.5">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onOpenRecent(item.id)}
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-2 text-left transition-colors hover:border-primary"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-foreground">{item.title}</div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {item.pixelWidth}×{item.pixelHeight} · {formatRelativeTime(item.capturedAt)}
                  </div>
                </div>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
