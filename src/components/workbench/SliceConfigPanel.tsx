import { RotateCcw, Scissors, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/cn';
import { MAX_CUSTOM_MAX_EDGE, MIN_CUSTOM_MAX_EDGE, SLICE_PRESETS } from '@/lib/slicing';
import type { ImageExportFormat, SlicePresetId } from '@/lib/types';

interface SliceConfigPanelProps {
  preset: SlicePresetId;
  customMaxEdge: number;
  imageFormat: ImageExportFormat;
  pdfPageWidthPt: number;
  pdfMarginPt: number;
  onChangePreset: (preset: SlicePresetId) => void;
  onChangeCustomMaxEdge: (value: number) => void;
  onChangeImageFormat: (format: ImageExportFormat) => void;
  onChangePdfPageWidth: (widthPt: number) => void;
  onChangePdfMargin: (marginPt: number) => void;
  onResetCuts: () => void;
  onResetCrop: () => void;
}

export function SliceConfigPanel({
  preset,
  customMaxEdge,
  imageFormat,
  pdfPageWidthPt,
  pdfMarginPt,
  onChangePreset,
  onChangeCustomMaxEdge,
  onChangeImageFormat,
  onChangePdfPageWidth,
  onChangePdfMargin,
  onResetCuts,
  onResetCrop,
}: SliceConfigPanelProps) {
  return (
    <div className="space-y-4">
      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-zinc-500 dark:text-zinc-400">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>AI 切片清晰度配置</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onResetCuts}
              title="按当前尺寸重新均匀切分"
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-xs font-medium text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-600"
            >
              <Scissors className="h-3 w-3" />
              <span>重切</span>
            </button>
            <button
              type="button"
              onClick={onResetCrop}
              title="恢复完整页面裁剪范围"
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-xs font-medium text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-600"
            >
              <RotateCcw className="h-3 w-3" />
              <span>还原</span>
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          {SLICE_PRESETS.map((item) => {
            const active = preset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangePreset(item.id)}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-left transition',
                  active
                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                    : 'border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700',
                )}
              >
                <div>
                  <div
                    className={cn(
                      'text-xs font-semibold',
                      active
                        ? 'text-indigo-700 dark:text-indigo-300'
                        : 'text-zinc-800 dark:text-zinc-200',
                    )}
                  >
                    {item.label}
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {item.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {preset === 'custom' && (
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
            <span className="text-xs text-zinc-600 dark:text-zinc-300">长边上限 (px)</span>
            <input
              type="number"
              min={MIN_CUSTOM_MAX_EDGE}
              max={MAX_CUSTOM_MAX_EDGE}
              step={64}
              value={customMaxEdge}
              onChange={(e) => onChangeCustomMaxEdge(Number(e.target.value) || 1568)}
              className="ml-auto h-8 w-24 rounded-md border border-zinc-300 bg-white px-2 text-right text-xs font-semibold text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>
        )}
      </section>

      <section className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
        <div className="mb-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200">
          导出参数配置
        </div>

        <div className="grid grid-cols-3 gap-2">
          <label className="block">
            <span className="mb-1 block text-[11px] text-zinc-500 dark:text-zinc-400">
              切片格式
            </span>
            <select
              aria-label="切片图片格式"
              value={imageFormat}
              onChange={(e) => onChangeImageFormat(e.target.value as ImageExportFormat)}
              className="h-8 w-full rounded-md border border-zinc-200 bg-white px-2 text-xs font-medium text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="png">PNG 无损</option>
              <option value="jpeg">JPG 轻量</option>
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] text-zinc-500 dark:text-zinc-400">
              PDF 宽 (pt)
            </span>
            <input
              type="number"
              min={200}
              max={4000}
              step={10}
              value={pdfPageWidthPt}
              onChange={(e) => onChangePdfPageWidth(Number(e.target.value) || 595)}
              className="h-8 w-full rounded-md border border-zinc-200 bg-white px-2 text-xs font-medium text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] text-zinc-500 dark:text-zinc-400">
              PDF 边距
            </span>
            <input
              type="number"
              min={0}
              max={120}
              step={4}
              value={pdfMarginPt}
              onChange={(e) => onChangePdfMargin(Math.max(0, Number(e.target.value) || 0))}
              className="h-8 w-full rounded-md border border-zinc-200 bg-white px-2 text-xs font-medium text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </label>
        </div>

        <p className="mt-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          调好上方配置与左侧切割线后，点右上角「导出」即可一键生成 PDF 或切片 ZIP。
        </p>
      </section>
    </div>
  );
}
