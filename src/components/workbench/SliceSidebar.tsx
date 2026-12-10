import { Check, Copy, Download, Eye, EyeOff, Loader2 } from 'lucide-react';
import { SliceConfigPanel } from '@/components/workbench/SliceConfigPanel';
import { cn } from '@/lib/cn';
import { formatShortcut } from '@/lib/platform';
import type { ImageExportFormat, SlicePresetId, SliceSegment } from '@/lib/types';

interface SliceSidebarProps {
  preset: SlicePresetId;
  customMaxEdge: number;
  resolvedMaxEdge: number | null;
  slices: readonly SliceSegment[];
  activeSliceIndex: number | null;
  copiedIndexes: ReadonlySet<number>;
  busySliceIndex: number | null;
  imageFormat: ImageExportFormat;
  pdfPageWidthPt: number;
  pdfMarginPt: number;
  onChangePreset: (preset: SlicePresetId) => void;
  onChangeCustomMaxEdge: (value: number) => void;
  onResetCuts: () => void;
  onResetCrop: () => void;
  onSelectSlice: (index: number) => void;
  onToggleSliceEnabled: (index: number) => void;
  onCopySlice: (slice: SliceSegment) => void;
  onDownloadSlice: (slice: SliceSegment) => void;
  onChangeImageFormat: (format: ImageExportFormat) => void;
  onChangePdfPageWidth: (widthPt: number) => void;
  onChangePdfMargin: (marginPt: number) => void;
}

export function SliceSidebar({
  preset,
  customMaxEdge,
  resolvedMaxEdge,
  slices,
  activeSliceIndex,
  copiedIndexes,
  busySliceIndex,
  imageFormat,
  pdfPageWidthPt,
  pdfMarginPt,
  onChangePreset,
  onChangeCustomMaxEdge,
  onResetCuts,
  onResetCrop,
  onSelectSlice,
  onToggleSliceEnabled,
  onCopySlice,
  onDownloadSlice,
  onChangeImageFormat,
  onChangePdfPageWidth,
  onChangePdfMargin,
}: SliceSidebarProps) {
  const enabledCount = slices.filter((slice) => slice.enabled).length;
  const copyShortcut = formatShortcut('C');
  const pasteShortcut = formatShortcut('V');

  return (
    <aside className="flex h-full w-[380px] shrink-0 flex-col border-l border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <SliceConfigPanel
          preset={preset}
          customMaxEdge={customMaxEdge}
          imageFormat={imageFormat}
          pdfPageWidthPt={pdfPageWidthPt}
          pdfMarginPt={pdfMarginPt}
          onChangePreset={onChangePreset}
          onChangeCustomMaxEdge={onChangeCustomMaxEdge}
          onChangeImageFormat={onChangeImageFormat}
          onChangePdfPageWidth={onChangePdfPageWidth}
          onChangePdfMargin={onChangePdfMargin}
          onResetCuts={onResetCuts}
          onResetCrop={onResetCrop}
        />

        <section>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-zinc-500 dark:text-zinc-400">
              切片列表 · 已启用 {enabledCount}/{slices.length}
            </span>
            <span className="text-[11px] text-zinc-400">选中后按 {copyShortcut} 快捷复制</span>
          </div>

          <p className="mb-2.5 rounded-lg bg-zinc-100 px-2.5 py-2 text-[11px] leading-relaxed text-zinc-600 dark:bg-zinc-800/70 dark:text-zinc-400">
            单张点「复制」去 AI 按{' '}
            <kbd className="rounded bg-white px-1 py-0.5 font-mono text-[10px] font-semibold text-zinc-800 shadow-2xs dark:bg-zinc-900 dark:text-zinc-200">
              {pasteShortcut}
            </kbd>{' '}
            粘贴；多张直接点右上角「导出」打包 ZIP 或多页 PDF。
          </p>

          <ul className="space-y-2">
            {slices.map((slice) => {
              const isCopied = copiedIndexes.has(slice.index);
              const isBusy = busySliceIndex === slice.index;
              const isSelected = activeSliceIndex === slice.index;
              const longestEdge = Math.max(slice.outputWidth, slice.outputHeight);
              const isAiSafe =
                resolvedMaxEdge !== null ? longestEdge <= resolvedMaxEdge : longestEdge <= 2048;

              return (
                <li
                  key={slice.index}
                  onClick={() => onSelectSlice(slice.index)}
                  className={cn(
                    'flex items-center gap-2 rounded-lg border px-2.5 py-2 transition',
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
                      : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70',
                    !slice.enabled && 'opacity-55',
                  )}
                >
                  <button
                    type="button"
                    title={slice.enabled ? '排除此切片（导出时跳过）' : '重新启用此切片'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSliceEnabled(slice.index);
                    }}
                    className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    {slice.enabled ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        切片 #{slice.index + 1}
                      </span>
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-[10px] font-medium',
                          isAiSafe
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
                        )}
                      >
                        {isAiSafe ? 'AI 高清' : '超长图'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      输出 {slice.outputWidth} × {slice.outputHeight} px
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCopySlice(slice);
                    }}
                    className={cn(
                      'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs font-semibold whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-60',
                      isCopied
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300',
                    )}
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : isCopied ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{isCopied ? '已复制' : '复制'}</span>
                  </button>

                  <button
                    type="button"
                    title="单独下载这张切片"
                    disabled={isBusy}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDownloadSlice(slice);
                    }}
                    className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-zinc-200 text-zinc-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-indigo-500 dark:hover:text-indigo-300"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </aside>
  );
}
