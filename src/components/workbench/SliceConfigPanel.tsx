import { ClipboardPaste, ExternalLink, RotateCcw, Scissors, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/input';
import { NumericInput } from '@/components/ui/numeric-input';
import { ActionTooltip } from '@/components/ui/tooltip';
import { openShortcutsSettings, useExtensionShortcuts } from '@/hooks/useExtensionShortcuts';
import { cn } from '@/lib/cn';
import { getImageFormatMeta, IMAGE_FORMAT_OPTIONS } from '@/lib/image-format';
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
  onApplySuggestedCrop?: () => void;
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
  onApplySuggestedCrop,
}: SliceConfigPanelProps) {
  const shortcuts = useExtensionShortcuts();
  const hasUnassignedPasteShortcut =
    !shortcuts.pasteSlices.assigned || !shortcuts.pastePdf.assigned;

  async function handleOpenShortcutsSettings() {
    const result = await openShortcutsSettings();
    if (!result.ok) {
      toast.error(result.error);
    }
  }

  return (
    <aside className="flex h-full w-[300px] shrink-0 flex-col border-l border-border bg-card">
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="flex items-center gap-1.5 text-xs">
              <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />
              <span>AI 切片清晰度</span>
            </CardTitle>

            <div className="flex items-center gap-1">
              <ActionTooltip label="按当前上限重新均匀切分">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="重新均匀切片"
                  onClick={onResetCuts}
                >
                  <Scissors className="h-3.5 w-3.5" />
                </Button>
              </ActionTooltip>

              <ActionTooltip label="恢复完整页面首尾裁剪">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="还原首尾裁剪"
                  onClick={onResetCrop}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              </ActionTooltip>
            </div>
          </CardHeader>

          <CardContent className="space-y-1.5 pt-0">
            {onApplySuggestedCrop && (
              <ActionTooltip label="应用后可还原首尾裁剪">
                <Button size="sm" variant="outline" onClick={onApplySuggestedCrop}>
                  按建议裁剪底部
                </Button>
              </ActionTooltip>
            )}
            {SLICE_PRESETS.map((item) => {
              const active = preset === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangePreset(item.id)}
                  className={cn(
                    'flex w-full cursor-pointer flex-col rounded-lg border px-2.5 py-2 text-left transition-colors',
                    active ? 'border-primary bg-accent/60' : 'border-border hover:bg-muted/60',
                  )}
                >
                  <span
                    className={cn(
                      'text-xs font-semibold',
                      active ? 'text-accent-foreground' : 'text-foreground',
                    )}
                  >
                    {item.label}
                  </span>
                  <span className="mt-0.5 text-[11px] text-muted-foreground">
                    {item.description}
                  </span>
                </button>
              );
            })}

            {preset === 'custom' && (
              <div className="mt-2 flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-2">
                <span className="text-xs text-muted-foreground">长边上限 (px)</span>
                <NumericInput
                  ariaLabel="自定义切片长边上限"
                  min={MIN_CUSTOM_MAX_EDGE}
                  max={MAX_CUSTOM_MAX_EDGE}
                  step={64}
                  value={customMaxEdge}
                  onCommit={onChangeCustomMaxEdge}
                  className="ml-auto w-24 text-right"
                />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-xs">导出参数</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pt-0">
            <label className="block">
              <span className="mb-1 block text-[11px] text-muted-foreground">切片图片格式</span>
              <NativeSelect
                aria-label="切片图片格式"
                value={imageFormat}
                onChange={(e) => onChangeImageFormat(e.target.value as ImageExportFormat)}
              >
                {IMAGE_FORMAT_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.optionLabel}
                  </option>
                ))}
              </NativeSelect>
              <span className="mt-1.5 block text-[11px] leading-relaxed text-muted-foreground">
                {getImageFormatMeta(imageFormat).hint}
              </span>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-[11px] text-muted-foreground">PDF 宽 (pt)</span>
                <NumericInput
                  ariaLabel="PDF 页面宽度"
                  min={200}
                  max={4000}
                  step={10}
                  value={pdfPageWidthPt}
                  onCommit={onChangePdfPageWidth}
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] text-muted-foreground">PDF 边距 (pt)</span>
                <NumericInput
                  ariaLabel="PDF 页面边距"
                  min={0}
                  max={120}
                  step={4}
                  value={pdfMarginPt}
                  onCommit={onChangePdfMargin}
                />
              </label>
            </div>

            <p className="text-[11px] leading-relaxed text-muted-foreground">
              切割线同时作用于「切片预览」、ZIP 压缩包与高清多页 PDF，调好一次即可直接导出。
            </p>
          </CardContent>
        </Card>

        <Card className="border-primary/25 bg-accent/35">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-xs">
              <ClipboardPaste className="h-3.5 w-3.5 text-primary" />
              <span>去其他页面一键粘贴</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-0 text-[11px] leading-relaxed text-muted-foreground">
            <p>
              切割线与裁剪会自动保存。切到 AI 对话框或任意网页输入框，
              <strong className="font-medium text-foreground">右键 → DOMParcel</strong>{' '}
              即可一键粘贴全部切片或高清多页 PDF，也可直接按快捷键：
            </p>
            <div className="space-y-1.5">
              {[
                { label: '粘贴最近全部切片', state: shortcuts.pasteSlices },
                { label: '粘贴最近高清 PDF', state: shortcuts.pastePdf },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-2">
                  <span>{item.label}</span>
                  <ActionTooltip
                    label={
                      item.state.assigned
                        ? '点击前往浏览器修改快捷键'
                        : '浏览器未自动分配，点击前往绑定快捷键'
                    }
                  >
                    <button
                      type="button"
                      aria-label={
                        item.state.assigned
                          ? `修改「${item.label}」快捷键（当前 ${item.state.key}）`
                          : `前往浏览器绑定「${item.label}」快捷键`
                      }
                      onClick={() => void handleOpenShortcutsSettings()}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                        item.state.assigned
                          ? 'bg-card font-mono text-foreground ring-1 ring-border hover:ring-primary'
                          : 'border border-dashed border-primary/50 bg-card/80 text-primary hover:bg-primary/10',
                      )}
                    >
                      <span>{item.state.assigned ? item.state.key : '去绑定'}</span>
                      {!item.state.assigned && <ExternalLink className="h-2.5 w-2.5" />}
                    </button>
                  </ActionTooltip>
                </div>
              ))}
            </div>
            {hasUnassignedPasteShortcut && (
              <p className="text-[10px] text-muted-foreground/90">
                若快捷键因冲突或升级未自动生效，点「去绑定」即可在浏览器中重新设置。
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </aside>
  );
}
