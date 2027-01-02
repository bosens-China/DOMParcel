import { AlertCircle, Layers, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface BatchWaitingPlaceholderProps {
  completedCount: number;
  totalCount: number;
}

export function BatchWaitingPlaceholder({
  completedCount,
  totalCount,
}: BatchWaitingPlaceholderProps) {
  const safeTotal = Math.max(1, totalCount);
  const progressPercent = Math.min(100, Math.round((completedCount / safeTotal) * 100));

  return (
    <div className="flex h-full w-full items-center justify-center bg-canvas-ground p-6">
      <Card className="w-full max-w-sm text-center">
        <CardContent className="flex flex-col items-center gap-3 p-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-primary">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
          <div className="flex flex-col gap-1">
            <h2 className="text-sm font-semibold tabular-nums text-foreground">
              正在生成 {completedCount}/{totalCount} 个网页，完成后将自动预览
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              批量生成在后台静默进行，你可以在左侧列表查看实时进度。
            </p>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{ width: `${Math.max(12, progressPercent)}%` }}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

interface EmptyHistoryPlaceholderProps {
  hasOtherItems?: boolean;
}

export function EmptyHistoryPlaceholder({ hasOtherItems = false }: EmptyHistoryPlaceholderProps) {
  return (
    <div className="flex h-full w-full items-center justify-center bg-canvas-ground p-6">
      <Card className="w-full max-w-sm text-center">
        <CardContent className="flex flex-col items-center gap-3 p-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <Layers className="h-5 w-5" />
          </div>
          <div className="flex flex-col gap-1">
            <h2 className="text-sm font-semibold text-foreground">
              {hasOtherItems ? '暂未选中长图' : '还没有可编辑的长图'}
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {hasOtherItems
                ? '可在左侧列表选择已有长图，或对失败网页点击「重试」。'
                : '切换到任意普通网页，点击浏览器右上角 DOMParcel 图标生成长图或批量生成，完成后会在这里自动展示。'}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

interface CaptureErrorPlaceholderProps {
  error: string;
  onReload: () => void;
}

export function CaptureErrorPlaceholder({ error, onReload }: CaptureErrorPlaceholderProps) {
  return (
    <div className="flex h-full w-full items-center justify-center bg-canvas-ground p-6">
      <Card className="w-full max-w-md text-center">
        <CardContent className="flex flex-col items-center gap-3 p-6">
          <AlertCircle className="h-8 w-8 text-destructive" />
          <div className="flex flex-col gap-1">
            <h2 className="text-sm font-semibold text-foreground">加载长图时出现问题</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">{error}</p>
          </div>
          <Button type="button" size="sm" onClick={onReload}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>重新加载</span>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
