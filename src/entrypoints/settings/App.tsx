import { useEffect, useState } from 'react';
import { Info, Monitor, Moon, Scissors, SlidersHorizontal, Sun } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/input';
import { NumericInput } from '@/components/ui/numeric-input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/cn';
import { IMAGE_FORMAT_OPTIONS } from '@/lib/image-format';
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

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Toaster position="top-center" theme={resolvedTheme} richColors closeButton />

      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Scissors className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-bold leading-tight">DOMParcel</h1>
              <p className="text-[11px] text-muted-foreground">设置与关于</p>
            </div>
          </div>
          <Badge variant="outline">本地运行 · 自动保留 {CAPTURE_RETENTION_DAYS} 天</Badge>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-6">
        <Tabs value={activeTab} onValueChange={handleTabChange}>
          <TabsList className="mb-5">
            <TabsTrigger value="general">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>偏好设置</span>
            </TabsTrigger>
            <TabsTrigger value="about">
              <Info className="h-3.5 w-3.5" />
              <span>关于 DOMParcel</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>外观主题</CardTitle>
                <CardDescription>立即同步到弹窗、工作台与设置页</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-3 gap-2.5">
                  {THEME_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const active = theme === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => void setTheme(option.id)}
                        className={cn(
                          'flex cursor-pointer flex-col items-start gap-1 rounded-xl border p-3 text-left transition',
                          active
                            ? 'border-primary bg-accent/60'
                            : 'border-border bg-card hover:bg-muted/60',
                        )}
                      >
                        <Icon
                          className={cn(
                            'h-4 w-4',
                            active ? 'text-primary' : 'text-muted-foreground',
                          )}
                        />
                        <span className="text-xs font-semibold">{option.label}</span>
                        <span className="text-[11px] text-muted-foreground">{option.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>默认切片与导出参数</CardTitle>
                <CardDescription>每次新打开工作台时的初始规则</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {SLICE_PRESETS.map((item) => {
                    const active = prefs.defaultPreset === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() =>
                          void updatePref(
                            { defaultPreset: item.id as SlicePresetId },
                            '已保存默认切片规则',
                          )
                        }
                        className={cn(
                          'cursor-pointer rounded-lg border px-3 py-2 text-left transition',
                          active
                            ? 'border-primary bg-accent/60'
                            : 'border-border hover:bg-muted/60',
                        )}
                      >
                        <div className="text-xs font-semibold">{item.label}</div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {item.description}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className="block">
                    <span className="mb-1 block text-[11px] text-muted-foreground">
                      自定义上限 (px)
                    </span>
                    <NumericInput
                      ariaLabel="默认自定义切片上限"
                      min={MIN_CUSTOM_MAX_EDGE}
                      max={MAX_CUSTOM_MAX_EDGE}
                      step={64}
                      value={prefs.customMaxEdge}
                      onCommit={(value) =>
                        void updatePref({ customMaxEdge: value }, '已保存自定义清晰度上限')
                      }
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-[11px] text-muted-foreground">切片格式</span>
                    <NativeSelect
                      value={prefs.imageFormat}
                      onChange={(e) =>
                        void updatePref(
                          { imageFormat: e.target.value as ImageExportFormat },
                          '已更新默认图片格式',
                        )
                      }
                    >
                      {IMAGE_FORMAT_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.optionLabel}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-[11px] text-muted-foreground">
                      PDF 宽度 (pt)
                    </span>
                    <NumericInput
                      ariaLabel="默认 PDF 宽度"
                      min={200}
                      max={4000}
                      step={10}
                      value={prefs.pdfPageWidthPt}
                      onCommit={(value) =>
                        void updatePref({ pdfPageWidthPt: value }, '已保存默认 PDF 宽度')
                      }
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-[11px] text-muted-foreground">
                      PDF 边距 (pt)
                    </span>
                    <NumericInput
                      ariaLabel="默认 PDF 边距"
                      min={0}
                      max={120}
                      step={4}
                      value={prefs.pdfMarginPt}
                      onCommit={(value) =>
                        void updatePref({ pdfMarginPt: value }, '已保存默认 PDF 边距')
                      }
                    />
                  </label>
                </div>
              </CardContent>
            </Card>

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
