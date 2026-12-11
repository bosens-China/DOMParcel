import { useEffect, useRef, useState } from 'react';
import { useBoolean } from 'ahooks';
import { AlertCircle, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatBytes } from '@/lib/platform';
import { CAPTURE_RETENTION_DAYS, clearAllCaptures, listCaptureSummaries } from '@/lib/storage';
import type { CaptureSummary } from '@/lib/types';

export function CacheManageCard() {
  const [captures, setCaptures] = useState<CaptureSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [confirmOpen, confirmActions] = useBoolean(false);
  const [clearing, clearingActions] = useBoolean(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const summaries = await listCaptureSummaries();
        if (!active) return;
        setCaptures(summaries);
        setError(null);
      } catch {
        if (active) setError('读取本地缓存信息失败');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [reloadTick]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (confirmOpen && !dialog.open) {
      dialog.showModal();
    } else if (!confirmOpen && dialog.open) {
      dialog.close();
    }
  }, [confirmOpen]);

  async function handleClearCache() {
    clearingActions.setTrue();
    try {
      await clearAllCaptures();
      await browser.runtime.sendMessage({ type: 'REFRESH_CONTEXT_MENUS' }).catch(() => undefined);
      setCaptures([]);
      confirmActions.setFalse();
      toast.success('已清空所有本地截图缓存');
    } catch {
      toast.error('清空缓存失败，请重试');
    } finally {
      clearingActions.setFalse();
    }
  }

  const totalCacheBytes = captures.reduce((sum, item) => sum + item.byteSize, 0);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>本地缓存管理</CardTitle>
          <CardDescription>
            仅存于当前浏览器 IndexedDB，超过 {CAPTURE_RETENTION_DAYS} 天自动清理
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          {loading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>正在统计本地缓存...</span>
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 text-xs text-destructive">
              <AlertCircle className="h-3.5 w-3.5" />
              <span>{error}</span>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  setLoading(true);
                  setReloadTick((t) => t + 1);
                }}
              >
                <RefreshCw className="h-3 w-3" />
                <span>重试</span>
              </Button>
            </div>
          ) : (
            <div className="text-xs text-muted-foreground">
              当前缓存：<strong className="text-foreground">{captures.length}</strong> 条截图 ·{' '}
              <strong className="text-foreground">{formatBytes(totalCacheBytes)}</strong>
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            disabled={loading || Boolean(error) || captures.length === 0}
            onClick={confirmActions.setTrue}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>清空缓存</span>
          </Button>
        </CardContent>
      </Card>

      <dialog
        ref={dialogRef}
        onClose={confirmActions.setFalse}
        onClick={(event) => {
          if (event.target === dialogRef.current && !clearing) {
            confirmActions.setFalse();
          }
        }}
        className="m-auto w-[400px] max-w-[calc(100vw-32px)] rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-2xl backdrop:bg-zinc-950/55"
      >
        <h2 className="text-base font-semibold">确认清空全部本地截图缓存？</h2>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          此操作将永久删除本地保存的 {captures.length} 条截图记录（共 {formatBytes(totalCacheBytes)}
          ），删除后无法恢复；偏好设置不会受到影响。
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" size="sm" disabled={clearing} onClick={confirmActions.setFalse}>
            取消
          </Button>
          <Button
            variant="destructive"
            size="sm"
            disabled={clearing}
            onClick={() => void handleClearCache()}
          >
            {clearing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>清空中...</span>
              </>
            ) : (
              <span>确认清空全部缓存</span>
            )}
          </Button>
        </div>
      </dialog>
    </>
  );
}
