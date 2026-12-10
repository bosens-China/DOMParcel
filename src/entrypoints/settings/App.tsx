import { useEffect, useState } from 'react';
import { useBoolean } from 'ahooks';
import { Info, Monitor, Moon, Scissors, SlidersHorizontal, Sun, Trash2 } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/lib/platform';
import { MAX_CUSTOM_MAX_EDGE, MIN_CUSTOM_MAX_EDGE, SLICE_PRESETS } from '@/lib/slicing';
import {
  CAPTURE_RETENTION_DAYS,
  clearAllCaptures,
  DEFAULT_PREFERENCES,
  listCaptureSummaries,
  loadPreferences,
  savePreferences,
} from '@/lib/storage';
import type {
  CaptureSummary,
  ImageExportFormat,
  SettingsTabId,
  SlicePresetId,
  ThemeMode,
  UserPreferences,
} from '@/lib/types';
import { AboutTab } from './AboutTab';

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
  const { theme, setTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<SettingsTabId>(readInitialTab);
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [captures, setCaptures] = useState<CaptureSummary[]>([]);
  const [confirmClear, confirmClearActions] = useBoolean(false);
  const [clearing, clearingActions] = useBoolean(false);

  useEffect(() => {
    void Promise.all([loadPreferences(), listCaptureSummaries()]).then(([loaded, summaries]) => {
      setPrefs(loaded);
      setCaptures(summaries);
    });
  }, []);

  function handleTabChange(next: string) {
    const tab: SettingsTabId = next === 'about' ? 'about' : 'general';
    setActiveTab(tab);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    window.history.replaceState(null, '', url);
  }

  async function updatePref(partial: Partial<UserPreferences>, feedback?: string) {
    const next = await savePreferences(partial);
    setPrefs(next);
    if (feedback) {
      toast.success(feedback);
    }
  }

  async function handleClearCache() {
    clearingActions.setTrue();
    try {
      await clearAllCaptures();
      setCaptures([]);
      confirmClearActions.setFalse();
      toast.success('已清空所有本地截图缓存');
    } catch {
      toast.error('清空缓存失败，请重试');
    } finally {
      clearingActions.setFalse();
    }
  }

  const totalCacheBytes = captures.reduce((sum, item) => sum + item.byteSize, 0);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Toaster position="top-center" richColors closeButton />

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
                    <Input
                      type="number"
                      min={MIN_CUSTOM_MAX_EDGE}
                      max={MAX_CUSTOM_MAX_EDGE}
                      step={64}
                      value={prefs.customMaxEdge}
                      onChange={(e) =>
                        void updatePref({ customMaxEdge: Number(e.target.value) || 1568 })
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
                      <option value="png">PNG 无损</option>
                      <option value="jpeg">JPG 轻量</option>
                    </NativeSelect>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-[11px] text-muted-foreground">
                      PDF 宽度 (pt)
                    </span>
                    <Input
                      type="number"
                      min={200}
                      max={4000}
                      step={10}
                      value={prefs.pdfPageWidthPt}
                      onChange={(e) =>
                        void updatePref({ pdfPageWidthPt: Number(e.target.value) || 595 })
                      }
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-[11px] text-muted-foreground">
                      PDF 边距 (pt)
                    </span>
                    <Input
                      type="number"
                      min={0}
                      max={120}
                      step={4}
                      value={prefs.pdfMarginPt}
                      onChange={(e) =>
                        void updatePref({ pdfMarginPt: Math.max(0, Number(e.target.value) || 0) })
                      }
                    />
                  </label>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>本地缓存管理</CardTitle>
                <CardDescription>
                  仅存于当前浏览器 IndexedDB，超过 {CAPTURE_RETENTION_DAYS} 天自动清理
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-muted-foreground">
                  当前缓存：<strong className="text-foreground">{captures.length}</strong> 条截图 ·{' '}
                  <strong className="text-foreground">{formatBytes(totalCacheBytes)}</strong>
                </div>

                {!confirmClear ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={captures.length === 0}
                    onClick={confirmClearActions.setTrue}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>清空缓存</span>
                  </Button>
                ) : (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={clearing}
                      onClick={confirmClearActions.setFalse}
                    >
                      取消
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={clearing}
                      onClick={() => void handleClearCache()}
                    >
                      {clearing ? '清空中...' : '确认清空全部'}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="about">
            <AboutTab />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
