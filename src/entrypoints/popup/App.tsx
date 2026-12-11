import { useEffect, useState } from 'react';
import { useInterval } from 'ahooks';
import {
  AlertCircle,
  Camera,
  Clock,
  ExternalLink,
  Info,
  Loader2,
  Moon,
  RefreshCw,
  Scissors,
  Settings,
  Sparkles,
  Sun,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ActionTooltip } from '@/components/ui/tooltip';
import { useCaptureShortcut } from '@/hooks/useCaptureShortcut';
import { useTheme } from '@/hooks/useTheme';
import { formatRelativeTime } from '@/lib/platform';
import { SLICE_PRESETS } from '@/lib/slicing';
import {
  CAPTURE_RETENTION_DAYS,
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

const QUICK_PRESETS: readonly SlicePresetId[] = ['conservative', 'chatgpt', 'original'];

export function App() {
  const { resolvedTheme, toggleLightDark } = useTheme();
  const captureShortcut = useCaptureShortcut();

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
          setProgressText(res.progress.message ?? '渲染中...');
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
          setListError('读取本地截图记录失败');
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
            setErrorMessage(progress.message ?? '截图失败，请稍后重试。');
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
      setErrorMessage('保存默认清晰度失败，请稍后重试。');
    }
  }

  async function handleCapture() {
    if (capturing) return;
    setErrorMessage(null);
    setCapturing(true);
    setProgressText('渲染中...');

    try {
      const response = (await browser.runtime.sendMessage({
        type: 'CAPTURE_ACTIVE_TAB',
      })) as RuntimeResponse | undefined;

      if (!response?.ok) {
        setErrorMessage(response?.error ?? '截图失败，请稍后重试。');
        return;
      }

      window.close();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '截图失败，请稍后重试。');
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

  return (
    <div className="w-[332px] p-3.5 text-sm select-none">
      <header className="mb-3 flex items-center justify-between gap-2">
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

      <Card className="mb-3">
        <CardContent className="p-3">
          <p className="mb-2.5 text-xs text-muted-foreground">
            先手动滑完网页加载图片，再一键从 HTML 生成长图。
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
                  <span>渲染中...</span>
                </>
              ) : (
                <>
                  <Camera className="h-3.5 w-3.5" />
                  <span>生成长图</span>
                </>
              )}
            </Button>

            <ActionTooltip label={`快捷键 ${captureShortcut}`}>
              <Badge variant="outline" className="h-8 px-2 font-mono">
                {captureShortcut}
              </Badge>
            </ActionTooltip>
          </div>

          {capturing && progressText && (
            <p className="mt-2 truncate text-[11px] text-muted-foreground">{progressText}</p>
          )}

          {errorMessage && (
            <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs text-destructive">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </CardContent>
      </Card>

      <section className="mb-3">
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          <span>默认 AI 清晰度</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {QUICK_PRESETS.map((presetId) => {
            const config = SLICE_PRESETS.find((item) => item.id === presetId)!;
            const active = prefs.defaultPreset === presetId;
            return (
              <Button
                key={presetId}
                variant={active ? 'default' : 'outline'}
                size="xs"
                onClick={() => void handleSelectPreset(presetId)}
              >
                {config.shortLabel}
              </Button>
            );
          })}
        </div>
      </section>

      <section>
        <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5 font-medium">
            <Clock className="h-3.5 w-3.5" />
            <span>最近截图</span>
          </div>
          <span className="text-[11px]">保留 {CAPTURE_RETENTION_DAYS} 天</span>
        </div>

        {loadingList ? (
          <div className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
            读取中...
          </div>
        ) : listError ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs text-destructive">
            <span>{listError}</span>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setLoadingList(true);
                setReloadTick((t) => t + 1);
              }}
            >
              <RefreshCw className="h-3 w-3" />
              <span>重试</span>
            </Button>
          </div>
        ) : recent.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
            暂无缓存截图
          </div>
        ) : (
          <ul className="space-y-1.5">
            {recent.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => void handleOpenRecent(item.id)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-2 text-left transition-colors hover:border-primary"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-foreground">{item.title}</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {item.pixelWidth}×{item.pixelHeight} · {formatRelativeTime(item.capturedAt)}
                    </div>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
