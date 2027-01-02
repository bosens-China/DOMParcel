import { useEffect, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { formatBytes } from '@/lib/platform';
import { CAPTURE_RETENTION_DAYS, listCaptureSummaries } from '@/lib/storage';
import type { CaptureSummary, RuntimeResponse } from '@/lib/types';

export function CacheManageCard() {
  const [captures, setCaptures] = useState<CaptureSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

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

  async function handleClearCache() {
    setClearing(true);
    try {
      const res = (await browser.runtime.sendMessage({
        type: 'CLEAR_ALL_CAPTURES',
      })) as RuntimeResponse | undefined;
      if (!res?.ok) {
        throw new Error(res?.error ?? '清空缓存失败');
      }
      setCaptures([]);
      setConfirmOpen(false);
      toast.success('已清空全部本地长图缓存');
    } catch {
      toast.error('清空缓存失败，请重试');
    } finally {
      setClearing(false);
    }
  }

  const totalCacheBytes = captures.reduce((sum, item) => sum + item.byteSize, 0);

  return (
    <>
      <section className="flex flex-col gap-3 border-t border-border pt-6">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-sm font-semibold text-foreground">本地缓存管理</h2>
          <p className="text-xs text-muted-foreground tabular-nums">
            仅存于当前浏览器 IndexedDB，超过 {CAPTURE_RETENTION_DAYS} 天自动清理
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
          {loading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>正在统计本地缓存…</span>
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
            <div className="text-xs text-muted-foreground tabular-nums">
              当前缓存：<strong className="font-semibold text-foreground">{captures.length}</strong>{' '}
              条长图 ·{' '}
              <strong className="font-semibold text-foreground">
                {formatBytes(totalCacheBytes)}
              </strong>
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            disabled={loading || Boolean(error) || captures.length === 0}
            onClick={() => setConfirmOpen(true)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>清空缓存</span>
          </Button>
        </div>
      </section>

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!clearing) {
            setConfirmOpen(open);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认清空全部本地长图缓存？</AlertDialogTitle>
            <AlertDialogDescription className="tabular-nums">
              此操作将永久删除本地保存的 {captures.length} 条长图记录（共{' '}
              {formatBytes(totalCacheBytes)}），删除后无法恢复；偏好设置不会受到影响。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={clearing}>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={clearing}
              onClick={(event) => {
                event.preventDefault();
                void handleClearCache();
              }}
            >
              {clearing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>清空中…</span>
                </>
              ) : (
                <span>确认清空全部缓存</span>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
