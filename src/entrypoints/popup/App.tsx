import { useEffect, useState } from 'react';
import { useInterval } from 'ahooks';
import {
  AlertCircle,
  Camera,
  Info,
  Loader2,
  Moon,
  Scissors,
  Settings,
  Sparkles,
  Sun,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ShortcutKeyButton } from '@/components/ui/shortcut-key-button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ActionTooltip } from '@/components/ui/tooltip';
import { openShortcutsSettings, useExtensionShortcuts } from '@/hooks/useExtensionShortcuts';
import { useTheme } from '@/hooks/useTheme';
import { SLICE_PRESETS } from '@/lib/slicing';
import {
  DEFAULT_PREFERENCES,
  listCaptureSummaries,
  loadPreferences,
  savePreferences,
} from '@/lib/storage';
import type {
  CaptureProgress,
  CaptureSummary,
  RuntimeResponse,
  SettingsTabId,
  SlicePresetId,
  UserPreferences,
} from '@/lib/types';
import { RecentCapturesSection } from './RecentCapturesSection';

const QUICK_PRESETS: readonly SlicePresetId[] = ['conservative', 'chatgpt', 'original'];

export function App() {
  const { resolvedTheme, toggleLightDark } = useTheme();
  const shortcuts = useExtensionShortcuts();

  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [recent, setRecent] = useState<CaptureSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [capturing, setCapturing] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void loadPreferences()
      .then((loaded) => {
        if (mounted) setPrefs(loaded);
      })
      .catch(() => undefined);

    void browser.runtime
      .sendMessage({ type: 'GET_CAPTURE_STATUS' })
      .then((res: RuntimeResponse | undefined) => {
        if (!mounted || !res?.ok || !res.progress) return;
        if (res.progress.status === 'capturing' || res.progress.status === 'saving') {
          setCapturing(true);
          setProgressText(res.progress.message ?? '生成中…');
        }
      })
      .catch(() => undefined);

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const summaries = await listCaptureSummaries(3);
        if (!mounted) return;
        setRecent(summaries);
        setListError(null);
      } catch {
        if (mounted) {
          setListError('读取本地长图记录失败');
        }
      } finally {
        if (mounted) setLoadingList(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [reloadTick]);

  useInterval(
    () => {
      void browser.runtime
        .sendMessage({ type: 'GET_CAPTURE_STATUS' })
        .then((res: RuntimeResponse | undefined) => {
          const progress: CaptureProgress | undefined = res && res.ok ? res.progress : undefined;
          if (!progress) return;
          if (progress.message) {
            setProgressText(progress.message);
          }
          if (progress.status === 'done' || progress.status === 'idle') {
            setCapturing(false);
            setProgressText('');
            setLoadingList(true);
            setReloadTick((t) => t + 1);
          } else if (progress.status === 'error') {
            setCapturing(false);
            setErrorMessage(progress.message ?? '生成长图失败，请稍后重试。');
          }
        })
        .catch(() => undefined);
    },
    capturing ? 250 : undefined,
  );

  async function handleSelectPreset(preset: SlicePresetId) {
    setPrefs((prev) => ({ ...prev, defaultPreset: preset }));
    try {
      await savePreferences({ defaultPreset: preset });
    } catch {
      setErrorMessage('保存默认切片清晰度失败，请稍后重试。');
    }
  }

  async function handleCapture() {
    if (capturing) return;
    setErrorMessage(null);
    setCapturing(true);
    setProgressText('生成中…');

    try {
      const response = (await browser.runtime.sendMessage({
        type: 'CAPTURE_ACTIVE_TAB',
      })) as RuntimeResponse | undefined;

      if (!response?.ok) {
        setErrorMessage(response?.error ?? '生成长图失败，请稍后重试。');
        return;
      }

      window.close();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '生成长图失败，请稍后重试。');
    } finally {
      setCapturing(false);
      setProgressText('');
    }
  }

  async function handleOpenRecent(captureId: string) {
    setErrorMessage(null);
    try {
      const response = (await browser.runtime.sendMessage({
        type: 'OPEN_WORKBENCH',
        captureId,
      })) as RuntimeResponse | undefined;
      if (!response?.ok) {
        setErrorMessage(response?.error ?? '无法打开工作台。');
        return;
      }
      window.close();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '无法打开工作台。');
    }
  }

  async function handleOpenSettings(tab: SettingsTabId) {
    setErrorMessage(null);
    try {
      const response = (await browser.runtime.sendMessage({
        type: 'OPEN_SETTINGS',
        tab,
      })) as RuntimeResponse | undefined;
      if (response && !response.ok) {
        setErrorMessage(response.error);
        return;
      }
      window.close();
    } catch {
      setErrorMessage('无法打开设置页，请重试。');
    }
  }

  async function handleOpenShortcutsSettings() {
    setErrorMessage(null);
    const result = await openShortcutsSettings();
    if (!result.ok) {
      setErrorMessage(result.error);
      return;
    }
    window.close();
  }

  const isQuickPreset = QUICK_PRESETS.includes(prefs.defaultPreset);
  const activeCustomSummary =
    prefs.defaultPreset === 'custom'
      ? `自定义（${prefs.customMaxEdge} px）`
      : 'Gemini 大图（3072 px）';

  return (
    <div className="w-[332px] bg-background text-sm text-foreground select-none">
      <header className="flex items-center justify-between gap-2 border-b border-border bg-card px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Scissors className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-bold tracking-tight">DOMParcel</span>
        </div>

        <div className="flex items-center gap-1">
          <ActionTooltip label={resolvedTheme === 'dark' ? '切换浅色模式' : '切换深色模式'}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="切换主题"
              onClick={() => void toggleLightDark()}
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </Button>
          </ActionTooltip>

          <ActionTooltip label="偏好设置">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="打开偏好设置"
              onClick={() => void handleOpenSettings('general')}
            >
              <Settings className="h-3.5 w-3.5" />
            </Button>
          </ActionTooltip>

          <ActionTooltip label="关于 DOMParcel">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="打开关于页面"
              onClick={() => void handleOpenSettings('about')}
            >
              <Info className="h-3.5 w-3.5" />
            </Button>
          </ActionTooltip>
        </div>
      </header>

      <div className="flex flex-col gap-3.5 p-3.5">
        <section className="flex flex-col gap-2.5">
          <p className="text-xs leading-relaxed text-muted-foreground">
            先滑完网页确保图片加载，再一键生成完整长图。
          </p>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              disabled={capturing}
              onClick={() => void handleCapture()}
              className="flex-1"
            >
              {capturing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>生成中…</span>
                </>
              ) : (
                <>
                  <Camera className="h-3.5 w-3.5" />
                  <span>生成长图</span>
                </>
              )}
            </Button>

            {shortcuts.loaded ? (
              <ShortcutKeyButton
                size="sm"
                assigned={shortcuts.capture.assigned}
                shortcutKey={shortcuts.capture.key ?? undefined}
                unassignedLabel="去绑定"
                tooltip={
                  shortcuts.capture.assigned
                    ? `快捷键 ${shortcuts.capture.key}（点击前往修改）`
                    : '浏览器未自动分配快捷键，点击前往绑定'
                }
                aria-label={
                  shortcuts.capture.assigned
                    ? `修改生成长图快捷键（当前 ${shortcuts.capture.key}）`
                    : '前往浏览器绑定生成长图快捷键'
                }
                onClick={() => void handleOpenShortcutsSettings()}
              />
            ) : (
              <div
                aria-hidden="true"
                className="h-8 w-16 shrink-0 rounded-lg border border-border/60 bg-muted/40"
              />
            )}
          </div>

          {capturing && progressText && (
            <p className="truncate text-xs text-muted-foreground">{progressText}</p>
          )}

          {errorMessage && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs text-destructive">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </section>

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
              void handleSelectPreset(value as SlicePresetId);
            }}
            aria-label="默认 AI 清晰度"
            className="grid w-full grid-cols-3"
          >
            {QUICK_PRESETS.map((presetId) => {
              const config = SLICE_PRESETS.find((item) => item.id === presetId)!;
              return (
                <ToggleGroupItem
                  key={presetId}
                  value={presetId}
                  className="w-full px-1.5 tabular-nums"
                >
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
                onClick={() => void handleOpenSettings('general')}
              >
                去设置
              </Button>
            </div>
          )}
        </section>

        <RecentCapturesSection
          loading={loadingList}
          error={listError}
          items={recent}
          onRetry={() => {
            setLoadingList(true);
            setReloadTick((t) => t + 1);
          }}
          onOpenRecent={(captureId) => void handleOpenRecent(captureId)}
        />
      </div>
    </div>
  );
}
