import { useState } from 'react';
import { Loader2, RotateCcw, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { formatRelativeTime } from '@/lib/platform';
import type { BatchCaptureItem, CaptureSummary } from '@/lib/types';

interface CaptureHistoryRowProps {
  captureId: string;
  title: string;
  subtitle: string;
  isSelected: boolean;
  isEdited: boolean;
  onSelect: (captureId: string) => void;
  onDelete: (captureId: string) => Promise<void>;
}

export function CaptureHistoryRow({
  captureId,
  title,
  subtitle,
  isSelected,
  isEdited,
  onSelect,
  onDelete,
}: CaptureHistoryRowProps) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleConfirmDelete() {
    setDeleting(true);
    try {
      await onDelete(captureId);
    } finally {
      setDeleting(false);
      setConfirming(false);
    }
  }

  if (confirming) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-destructive/35 bg-destructive/5 px-2.5 py-2">
        <span className="truncate text-xs font-medium text-foreground">确认删除？</span>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="h-8 flex-1"
            disabled={deleting}
            onClick={() => void handleConfirmDelete()}
          >
            {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            <span>确认</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 flex-1"
            disabled={deleting}
            onClick={() => setConfirming(false)}
          >
            取消
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'group relative flex items-center gap-1 rounded-lg border transition-colors',
        isSelected
          ? 'border-primary/45 bg-accent/70 text-accent-foreground'
          : 'border-transparent hover:bg-muted/70',
      )}
    >
      <button
        type="button"
        onClick={() => onSelect(captureId)}
        className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1 rounded-lg px-2.5 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-xs font-medium',
              isSelected ? 'text-accent-foreground' : 'text-foreground',
            )}
            title={title}
          >
            {title || '未命名网页'}
          </span>
          {isEdited && (
            <Badge variant="default" className="shrink-0">
              已修改
            </Badge>
          )}
        </div>
        <span className="truncate text-[11px] tabular-nums text-muted-foreground">{subtitle}</span>
      </button>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`删除「${title || '未命名网页'}」`}
        className="mr-1 h-8 w-8 shrink-0 text-muted-foreground opacity-70 transition-opacity hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100"
        onClick={() => setConfirming(true)}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

interface BatchPendingRowProps {
  item: BatchCaptureItem;
}

export function BatchPendingRow({ item }: BatchPendingRowProps) {
  const progressText =
    item.progressMessage ||
    (item.status === 'saving'
      ? '正在保存到本地工作台…'
      : item.status === 'capturing'
        ? '正在生成长图…'
        : '等待生成…');

  const progressWidth =
    item.status === 'saving' ? 'w-4/5' : item.status === 'capturing' ? 'w-1/2' : 'w-1/5';

  return (
    <div
      aria-disabled="true"
      className="flex cursor-not-allowed flex-col gap-1.5 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-2 opacity-80 select-none"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className="min-w-0 flex-1 truncate text-xs font-medium text-foreground"
          title={item.title}
        >
          {item.title || '未命名网页'}
        </span>
        <Badge variant="secondary" className="shrink-0 gap-1">
          <Loader2 className="h-3 w-3 animate-spin" />
          <span>渲染中</span>
        </Badge>
      </div>
      <span className="truncate text-[11px] text-muted-foreground">{progressText}</span>
      <div className="h-1 w-full overflow-hidden rounded-full bg-border/80">
        <div
          className={cn(
            'h-full rounded-full bg-primary/70 transition-[width] duration-300',
            progressWidth,
            item.status !== 'queued' && 'animate-pulse',
          )}
        />
      </div>
    </div>
  );
}

interface BatchErrorRowProps {
  item: BatchCaptureItem;
  onRetry: (batchIndex: number) => Promise<void>;
  onDismiss: (batchIndex: number) => Promise<void>;
}

export function BatchErrorRow({ item, onRetry, onDismiss }: BatchErrorRowProps) {
  const [busy, setBusy] = useState<'retry' | 'dismiss' | null>(null);
  const reason = item.error || '生成长图失败，可重试或移除。';

  async function handleRetry() {
    setBusy('retry');
    try {
      await onRetry(item.batchIndex);
    } finally {
      setBusy(null);
    }
  }

  async function handleDismiss() {
    setBusy('dismiss');
    try {
      await onDismiss(item.batchIndex);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className="min-w-0 flex-1 truncate text-xs font-medium text-foreground"
          title={item.title}
        >
          {item.title || '未命名网页'}
        </span>
        <Badge variant="destructive" className="shrink-0">
          失败
        </Badge>
      </div>
      <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground" title={reason}>
        {reason}
      </p>
      <div className="flex items-center gap-1.5 pt-0.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 flex-1"
          disabled={busy !== null}
          onClick={() => void handleRetry()}
        >
          {busy === 'retry' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RotateCcw className="h-3.5 w-3.5" />
          )}
          <span>重试</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 px-2.5 text-muted-foreground hover:text-foreground"
          disabled={busy !== null}
          onClick={() => void handleDismiss()}
        >
          {busy === 'dismiss' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <X className="h-3.5 w-3.5" />
          )}
          <span>移除</span>
        </Button>
      </div>
    </div>
  );
}

export function formatCaptureSubtitle(summary: CaptureSummary | undefined): string {
  if (!summary) return '已生成';
  return `${summary.pixelWidth}×${summary.pixelHeight} · ${formatRelativeTime(summary.capturedAt)}`;
}
