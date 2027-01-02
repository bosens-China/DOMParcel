import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { SLICE_PRESETS } from '@/lib/slicing';
import type { SlicePresetId, UserPreferences } from '@/lib/types';

const QUICK_PRESETS: readonly SlicePresetId[] = ['conservative', 'chatgpt', 'original'];

interface QuickPresetSectionProps {
  prefs: UserPreferences;
  onSelectPreset: (preset: SlicePresetId) => void;
  onOpenSettings: () => void;
}

export function QuickPresetSection({
  prefs,
  onSelectPreset,
  onOpenSettings,
}: QuickPresetSectionProps) {
  const isQuickPreset = QUICK_PRESETS.includes(prefs.defaultPreset);
  const activeCustomSummary =
    prefs.defaultPreset === 'custom'
      ? `自定义（${prefs.customMaxEdge} px）`
      : 'Gemini 大图（3072 px）';

  return (
    <section className="flex flex-col gap-2 border-t border-border pt-3">
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Sparkles className="h-3.5 w-3.5 text-primary" />
        <span>默认 AI 清晰度</span>
      </div>

      <ToggleGroup
        type="single"
        value={isQuickPreset ? prefs.defaultPreset : ''}
        onValueChange={(value) => {
          if (!value) return;
          onSelectPreset(value as SlicePresetId);
        }}
        aria-label="默认 AI 清晰度"
        className="grid w-full grid-cols-3"
      >
        {QUICK_PRESETS.map((presetId) => {
          const config = SLICE_PRESETS.find((item) => item.id === presetId)!;
          return (
            <ToggleGroupItem key={presetId} value={presetId} className="w-full px-1.5 tabular-nums">
              {config.shortLabel}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>

      {!isQuickPreset && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground">
          <span className="truncate tabular-nums">
            当前默认：
            <strong className="font-medium text-foreground">{activeCustomSummary}</strong>
          </span>
          <Button
            variant="ghost"
            size="xs"
            className="h-6 shrink-0 px-1.5 text-xs text-primary hover:text-primary"
            onClick={onOpenSettings}
          >
            去设置
          </Button>
        </div>
      )}
    </section>
  );
}
