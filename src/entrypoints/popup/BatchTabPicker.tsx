import { useState } from 'react';
import { AlertCircle, ArrowLeft, Layers, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/cn';
import type { CapturableTabInfo } from '@/lib/types';

interface BatchTabPickerProps {
  tabs: readonly CapturableTabInfo[];
  onBack: () => void;
  onStartBatch: (tabIds: number[]) => Promise<string | null>;
}

function getInitialSelectedIds(tabs: readonly CapturableTabInfo[]): Set<number> {
  const highlightedTabs = tabs.filter((tab) => tab.highlighted);
  if (highlightedTabs.length >= 2) {
    const readyHighlighted = highlightedTabs.filter((tab) => !tab.discarded);
    if (readyHighlighted.length > 0) {
      return new Set(readyHighlighted.map((tab) => tab.id));
    }
  }

  const activeReady = tabs.find((tab) => tab.active && !tab.discarded);
  if (activeReady) {
    return new Set([activeReady.id]);
  }

  const firstReady = tabs.find((tab) => !tab.discarded);
  if (firstReady) {
    return new Set([firstReady.id]);
  }

  return new Set();
}

function formatHostname(url: string): string {
  try {
    return new URL(url).hostname || url;
  } catch {
    return url;
  }
}

export function BatchTabPicker({ tabs, onBack, onStartBatch }: BatchTabPickerProps) {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => getInitialSelectedIds(tabs));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const readyTabs = tabs.filter((tab) => !tab.discarded);
  const orderedSelectedIds = tabs.filter((tab) => selectedIds.has(tab.id)).map((tab) => tab.id);
  const selectedCount = orderedSelectedIds.length;
  const allReadySelected =
    readyTabs.length > 0 && readyTabs.every((tab) => selectedIds.has(tab.id));
  const canClear = allReadySelected || (readyTabs.length === 0 && selectedCount > 0);

  function handleToggleTab(tabId: number) {
    setSubmitError(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tabId)) {
        next.delete(tabId);
      } else {
        next.add(tabId);
      }
      return next;
    });
  }

  function handleToggleSelectAll() {
    setSubmitError(null);
    if (canClear) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds((prev) => new Set([...prev, ...readyTabs.map((tab) => tab.id)]));
  }

  async function handleConfirm() {
    if (selectedCount === 0 || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const error = await onStartBatch(orderedSelectedIds);
      if (error) {
        setSubmitError(error);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onBack}
          disabled={submitting}
          className="h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>返回</span>
        </Button>

        <span className="truncate text-xs font-semibold text-foreground">选择要生成的网页</span>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleToggleSelectAll}
          disabled={submitting || (!canClear && readyTabs.length === 0)}
          className="h-8 px-2 text-xs text-primary hover:text-primary"
        >
          {canClear ? '清空' : '全选'}
        </Button>
      </div>

      <p className="border-b border-border/60 bg-muted/35 px-3.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
        仅截取已加载内容，不自动滚动或刷新休眠页
      </p>

      <div className="max-h-[320px] overflow-y-auto p-2.5">
        {tabs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
            当前窗口暂无可生成长图的网页
          </div>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {tabs.map((tab) => {
              const checked = selectedIds.has(tab.id);
              const hostname = formatHostname(tab.url);

              return (
                <li key={tab.id}>
                  <div
                    onClick={() => {
                      if (!submitting) handleToggleTab(tab.id);
                    }}
                    className={cn(
                      'flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-2 transition-colors',
                      checked
                        ? 'border-primary/40 bg-accent/40'
                        : 'border-border bg-card hover:bg-muted/50',
                      submitting && 'pointer-events-none opacity-60',
                    )}
                  >
                    <Checkbox
                      checked={checked}
                      disabled={submitting}
                      aria-label={`选择 ${tab.title}`}
                      onClick={(event) => event.stopPropagation()}
                      onCheckedChange={() => handleToggleTab(tab.id)}
                    />

                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
                          {tab.title}
                        </span>
                        {tab.active && (
                          <Badge variant="default" className="shrink-0 px-1.5 py-0 text-[10px]">
                            当前
                          </Badge>
                        )}
                        {tab.discarded && (
                          <Badge variant="warning" className="shrink-0 px-1.5 py-0 text-[10px]">
                            休眠
                          </Badge>
                        )}
                      </div>
                      <span className="truncate text-[11px] text-muted-foreground">{hostname}</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-border bg-card px-3.5 py-2.5">
        {submitError && (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs text-destructive">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        <Button
          type="button"
          size="sm"
          disabled={selectedCount === 0 || submitting}
          onClick={() => void handleConfirm()}
          className="w-full tabular-nums"
        >
          {submitting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>正在启动…</span>
            </>
          ) : (
            <>
              <Layers className="h-3.5 w-3.5" />
              <span>生成所选（{selectedCount}）</span>
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
