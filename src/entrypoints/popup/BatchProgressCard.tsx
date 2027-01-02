import { ExternalLink, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { BatchCaptureState } from '@/lib/types';

interface BatchProgressCardProps {
  batchState: BatchCaptureState;
  onOpenWorkbench: () => void;
}

export function BatchProgressCard({ batchState, onOpenWorkbench }: BatchProgressCardProps) {
  const totalCount = batchState.items.length;
  const completedCount = batchState.items.filter(
    (item) => item.status === 'done' || item.status === 'error',
  ).length;
  const failedCount = batchState.items.filter((item) => item.status === 'error').length;
  const activeItem = batchState.items.find(
    (item) => item.status === 'capturing' || item.status === 'saving',
  );
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
          <span>批量生成中</span>
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">
          已完成 {completedCount} / {totalCount} 个网页
          {failedCount > 0 ? ` · ${failedCount} 个失败` : ''}
        </span>
      </div>

      <div
        role="progressbar"
        aria-label="批量生成进度"
        aria-valuemin={0}
        aria-valuemax={totalCount}
        aria-valuenow={completedCount}
        className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>

      {activeItem && (
        <p className="truncate text-xs text-muted-foreground" title={activeItem.title}>
          正在生成：{activeItem.title}
        </p>
      )}

      <Button size="sm" onClick={onOpenWorkbench} className="w-full">
        <ExternalLink className="h-3.5 w-3.5" />
        <span>打开工作台</span>
      </Button>
    </div>
  );
}
