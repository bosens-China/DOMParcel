import { useEffect, useState } from 'react';
import { ChevronDown, Info, Monitor, Moon, Scissors, SlidersHorizontal, Sun } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { NumericInput } from '@/components/ui/numeric-input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/cn';
import { getImageFormatMeta, IMAGE_FORMAT_OPTIONS } from '@/lib/image-format';
import {
  MAX_PDF_MARGIN_PT,
  MAX_PDF_PAGE_WIDTH_PT,
  MIN_PDF_MARGIN_PT,
  MIN_PDF_PAGE_WIDTH_PT,
} from '@/lib/pdf-export';
import { MAX_CUSTOM_MAX_EDGE, MIN_CUSTOM_MAX_EDGE, SLICE_PRESETS } from '@/lib/slicing';
import {
  CAPTURE_RETENTION_DAYS,
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreferences,
} from '@/lib/storage';
import type {
  ImageExportFormat,
  SettingsTabId,
  SlicePresetId,
  ThemeMode,
  UserPreferences,
} from '@/lib/types';
import { AboutTab } from './AboutTab';
import { CacheManageCard } from './CacheManageCard';

const THEME_OPTIONS: ReadonlyArray<{
  id: ThemeMode;
  label: string;
  desc: string;
  icon: typeof Sun;
}> = [
  { id: 'light', label: '浅色', desc: '始终明亮清爽', icon: Sun },
  { id: 'dark', label: '深色', desc: '夜间护眼舒适', icon: Moon },
  { id: 'system', label: '跟随系统', desc: '自动匹配外观', icon: Monitor },
];

function readInitialTab(): SettingsTabId {
  const param = new URLSearchParams(window.location.search).get('tab');
  return param === 'about' ? 'about' : 'general';
}

export function App() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<SettingsTabId>(readInitialTab);
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void loadPreferences()
      .then((loaded) => {
        if (active) setPrefs(loaded);
      })
      .catch(() => {
        if (active) toast.error('读取偏好设置失败，已使用默认值');
      });

    return () => {
      active = false;
    };
  }, []);

  function handleTabChange(next: string) {
    const tab: SettingsTabId = next === 'about' ? 'about' : 'general';
    setActiveTab(tab);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    window.history.replaceState(null, '', url);
  }

  async function updatePref(partial: Partial<UserPreferences>, feedback?: string) {
    try {
      const next = await savePreferences(partial);
      setPrefs(next);
      if (feedback) {
        toast.success(feedback);
      }
    } catch {
      toast.error('保存设置失败，请稍后重试');
    }
  }

  const formatMeta = getImageFormatMeta(prefs.imageFormat);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Toaster position="top-center" theme={resolvedTheme} richColors closeButton />

      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-5 py-3.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Scissors className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold leading-tight tracking-tight">DOMParcel</h1>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              设置与关于 · 仅在本地运行，缓存自动保留 {CAPTURE_RETENTION_DAYS} 天
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-6">
        <Tabs value={activeTab} onValueChange={handleTabChange}>
          <TabsList className="mb-6">
            <TabsTrigger value="general">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>偏好设置</span>
            </TabsTrigger>
            <TabsTrigger value="about">
              <Info className="h-3.5 w-3.5" />
              <span>关于 DOMParcel</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="flex flex-col gap-6">
            <section className="flex flex-col gap-3">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-sm font-semibold text-foreground">外观主题</h2>
                <p className="text-xs text-muted-foreground">立即同步到弹窗、工作台与设置页</p>
              </div>

              <RadioGroup
                value={theme}
                onValueChange={(value) => void setTheme(value as ThemeMode)}
                aria-label="外观主题"
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
              >
                {THEME_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  return (
                    <RadioGroupItem
                      key={option.id}
                      value={option.id}
                      variant="card"
                      className="gap-1.5 transition-colors"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <Icon className="h-4 w-4 text-muted-foreground transition-colors group-data-[state=checked]:text-primary" />
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full bg-primary opacity-0 transition-opacity group-data-[state=checked]:opacity-100"
                        />
                      </div>
                      <span className="text-xs font-semibold text-foreground">{option.label}</span>
                      <span className="text-xs text-muted-foreground">{option.desc}</span>
                    </RadioGroupItem>
                  );
                })}
              </RadioGroup>
            </section>

            <section className="flex flex-col gap-3 border-t border-border pt-6">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-sm font-semibold text-foreground">默认切片规则</h2>
                <p className="text-xs text-muted-foreground">每次新打开工作台时的初始切片方案</p>
              </div>

              <RadioGroup
                value={prefs.defaultPreset}
                onValueChange={(value) =>
                  void updatePref({ defaultPreset: value as SlicePresetId }, '已保存默认切片规则')
                }
                aria-label="默认切片规则"
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
              >
                {SLICE_PRESETS.map((item) => (
                  <RadioGroupItem
                    key={item.id}
                    value={item.id}
                    variant="card"
                    className={cn(
                      'gap-1 transition-colors',
                      item.id === 'custom' && 'sm:col-span-2',
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground tabular-nums">
                        {item.label}
                      </span>
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full bg-primary opacity-0 transition-opacity group-data-[state=checked]:opacity-100"
                      />
                    </div>
                    <span className="text-xs leading-relaxed text-muted-foreground">
                      {item.description}
                    </span>
                  </RadioGroupItem>
                ))}
              </RadioGroup>

              {prefs.defaultPreset === 'custom' && (
                <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/40 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-medium text-foreground">自定义上限（px）</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      可设范围 {MIN_CUSTOM_MAX_EDGE} px～{MAX_CUSTOM_MAX_EDGE}{' '}
                      px，限制单张切片长边像素
                    </span>
                  </div>
                  <NumericInput
                    ariaLabel="默认自定义切片上限"
                    min={MIN_CUSTOM_MAX_EDGE}
                    max={MAX_CUSTOM_MAX_EDGE}
                    step={64}
                    value={prefs.customMaxEdge}
                    className="sm:w-36"
                    onCommit={(value) =>
                      void updatePref({ customMaxEdge: value }, '已保存自定义清晰度上限')
                    }
                  />
                </div>
              )}
            </section>

            <section className="flex flex-col gap-3 border-t border-border pt-6">
              <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto w-full justify-between gap-3 rounded-xl px-4 py-3 text-left font-normal"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-sm font-semibold text-foreground">高级导出参数</span>
                      <span className="text-xs text-muted-foreground">
                        默认切片格式与 PDF 页面尺寸
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground tabular-nums">
                      <span>
                        {formatMeta.shortLabel} · PDF {prefs.pdfPageWidthPt} pt /{' '}
                        {prefs.pdfMarginPt} pt
                      </span>
                      <ChevronDown
                        className={cn(
                          'h-4 w-4 text-muted-foreground transition-transform',
                          advancedOpen && 'rotate-180',
                        )}
                      />
                    </div>
                  </Button>
                </CollapsibleTrigger>

                <CollapsibleContent className="pt-3">
                  <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div className="flex flex-col gap-1.5">
                        <span
                          id="settings-image-format-label"
                          className="text-xs font-medium text-foreground"
                        >
                          切片格式
                        </span>
                        <Select
                          value={prefs.imageFormat}
                          onValueChange={(value) =>
                            void updatePref(
                              { imageFormat: value as ImageExportFormat },
                              '已更新默认切片格式',
                            )
                          }
                        >
                          <SelectTrigger aria-labelledby="settings-image-format-label">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {IMAGE_FORMAT_OPTIONS.map((option) => (
                              <SelectItem key={option.id} value={option.id}>
                                {option.optionLabel}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-foreground">PDF 宽度（pt）</span>
                        <NumericInput
                          ariaLabel="默认 PDF 宽度"
                          min={MIN_PDF_PAGE_WIDTH_PT}
                          max={MAX_PDF_PAGE_WIDTH_PT}
                          step={10}
                          value={prefs.pdfPageWidthPt}
                          onCommit={(value) =>
                            void updatePref({ pdfPageWidthPt: value }, '已保存默认 PDF 宽度')
                          }
                        />
                      </label>

                      <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-foreground">PDF 边距（pt）</span>
                        <NumericInput
                          ariaLabel="默认 PDF 边距"
                          min={MIN_PDF_MARGIN_PT}
                          max={MAX_PDF_MARGIN_PT}
                          step={4}
                          value={prefs.pdfMarginPt}
                          onCommit={(value) =>
                            void updatePref({ pdfMarginPt: value }, '已保存默认 PDF 边距')
                          }
                        />
                      </label>
                    </div>

                    <p className="text-xs leading-relaxed text-muted-foreground">
                      切片格式用于单张下载、ZIP 与粘贴。{formatMeta.hint}
                    </p>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            </section>

            <CacheManageCard />
          </TabsContent>

          <TabsContent value="about">
            <AboutTab />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
