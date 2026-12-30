import { ClipboardPaste, RotateCcw, Scissors, Settings, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { NumericInput } from '@/components/ui/numeric-input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ShortcutKeyButton } from '@/components/ui/shortcut-key-button';
import { ActionTooltip } from '@/components/ui/tooltip';
import { SliceAdvancedSection } from '@/components/workbench/SliceAdvancedSection';
import { openShortcutsSettings, useExtensionShortcuts } from '@/hooks/useExtensionShortcuts';
import { MAX_CUSTOM_MAX_EDGE, MIN_CUSTOM_MAX_EDGE, SLICE_PRESETS } from '@/lib/slicing';
import type { ImageExportFormat, SlicePresetId } from '@/lib/types';

interface SliceConfigPanelProps {
  preset: SlicePresetId;
  customMaxEdge: number;
  imageFormat: ImageExportFormat;
  pdfPageWidthPt: number;
  pdfMarginPt: number;
  differsFromGlobalDefaults: boolean;
  onChangePreset: (preset: SlicePresetId) => void;
  onChangeCustomMaxEdge: (value: number) => void;
  onChangeImageFormat: (format: ImageExportFormat) => void;
  onChangePdfPageWidth: (widthPt: number) => void;
  onChangePdfMargin: (marginPt: number) => void;
  onResetCuts: () => void;
  onResetCrop: () => void;
  onApplySuggestedCrop?: () => void;
  onSaveAsGlobalDefaults: () => void;
  onOpenGlobalSettings: () => void;
}

export function SliceConfigPanel({
  preset,
  customMaxEdge,
  imageFormat,
  pdfPageWidthPt,
  pdfMarginPt,
  differsFromGlobalDefaults,
  onChangePreset,
  onChangeCustomMaxEdge,
  onChangeImageFormat,
  onChangePdfPageWidth,
  onChangePdfMargin,
  onResetCuts,
  onResetCrop,
  onApplySuggestedCrop,
  onSaveAsGlobalDefaults,
  onOpenGlobalSettings,
}: SliceConfigPanelProps) {
  const shortcuts = useExtensionShortcuts();
  const hasUnassignedPasteShortcut =
    shortcuts.loaded && (!shortcuts.pasteSlices.assigned || !shortcuts.pastePdf.assigned);

  async function handleOpenShortcutsSettings() {
    const result = await openShortcutsSettings();
    if (!result.ok) {
      toast.error(result.error);
    }
  }

  return (
    <aside className="flex h-full w-[300px] shrink-0 flex-col border-l border-border bg-card">
      <div className="flex flex-col gap-2 border-b border-border bg-muted/35 px-4 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">修改仅作用于当前长图</span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-6 px-1.5 text-xs text-muted-foreground hover:text-foreground"
            onClick={onOpenGlobalSettings}
          >
            <Settings className="h-3.5 w-3.5" />
            <span>全局默认设置</span>
          </Button>
        </div>

        {differsFromGlobalDefaults && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/25 bg-accent/50 px-2.5 py-1.5">
            <span className="text-xs text-accent-foreground">与全局默认不同</span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="h-6 border-primary/30 bg-card px-2 text-xs text-foreground hover:bg-muted"
              onClick={onSaveAsGlobalDefaults}
            >
              存为全局默认
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col overflow-y-auto">
        <section className="flex flex-col gap-3 border-b border-border p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />
              <span>AI 切片清晰度</span>
            </h2>

            <div className="flex items-center gap-1">
              <ActionTooltip label="按当前上限重新均匀切分">
                <Button
                  type="button"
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
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="还原首尾裁剪"
                  onClick={onResetCrop}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              </ActionTooltip>
            </div>
          </div>

          {onApplySuggestedCrop && (
            <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/40 p-2.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full"
                onClick={onApplySuggestedCrop}
              >
                裁剪底部留白
              </Button>
              <p className="text-xs text-muted-foreground">可点上方「还原首尾裁剪」撤销</p>
            </div>
          )}

          <RadioGroup
            value={preset}
            onValueChange={(value) => onChangePreset(value as SlicePresetId)}
            aria-label="AI 切片清晰度"
            className="gap-2"
          >
            {SLICE_PRESETS.map((item) => (
              <RadioGroupItem
                key={item.id}
                value={item.id}
                variant="card"
                className="rounded-lg px-3 py-2"
              >
                <span className="text-xs font-semibold text-foreground group-data-[state=checked]:text-accent-foreground">
                  {item.label}
                </span>
                <span className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {item.description}
                </span>
              </RadioGroupItem>
            ))}
          </RadioGroup>

          {preset === 'custom' && (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-2">
              <span className="text-xs text-muted-foreground">自定义上限（px）</span>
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
        </section>

        <SliceAdvancedSection
          imageFormat={imageFormat}
          pdfPageWidthPt={pdfPageWidthPt}
          pdfMarginPt={pdfMarginPt}
          onChangeImageFormat={onChangeImageFormat}
          onChangePdfPageWidth={onChangePdfPageWidth}
          onChangePdfMargin={onChangePdfMargin}
        />

        <section className="flex flex-col gap-2.5 p-4 text-xs leading-relaxed text-muted-foreground">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <ClipboardPaste className="h-3.5 w-3.5 text-primary" />
            <span>去其他页面一键粘贴</span>
          </h2>

          <p>
            切割线与裁剪会自动保存。切到 AI 对话框或任意网页输入框，
            <strong className="font-medium text-foreground">右键 → DOMParcel</strong>{' '}
            即可一键粘贴全部切片或高清多页 PDF，也可直接按快捷键：
          </p>

          <div className="flex flex-col gap-2">
            {[
              { label: '粘贴最近全部切片', state: shortcuts.pasteSlices },
              { label: '粘贴最近高清 PDF', state: shortcuts.pastePdf },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-2">
                <span className="text-foreground/90">{item.label}</span>
                {shortcuts.loaded ? (
                  <ShortcutKeyButton
                    assigned={item.state.assigned}
                    shortcutKey={item.state.key ?? undefined}
                    tooltip={
                      item.state.assigned
                        ? '点击前往浏览器修改快捷键'
                        : '浏览器未自动分配，点击前往绑定快捷键'
                    }
                    aria-label={
                      item.state.assigned
                        ? `修改「${item.label}」快捷键（当前 ${item.state.key}）`
                        : `前往浏览器绑定「${item.label}」快捷键`
                    }
                    onClick={() => void handleOpenShortcutsSettings()}
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">读取中…</span>
                )}
              </div>
            ))}
          </div>

          {hasUnassignedPasteShortcut && (
            <p className="text-xs text-muted-foreground">
              若快捷键因冲突或更新未自动生效，点「去绑定」即可在浏览器中重新设置。
            </p>
          )}
        </section>
      </div>
    </aside>
  );
}
