import { useEffect, useState } from 'react';
import {
  Camera,
  Clock,
  ExternalLink,
  Info,
  Loader2,
  Scissors,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import { AboutDialog } from '@/components/AboutDialog';
import { cn } from '@/lib/cn';
import { formatRelativeTime, formatShortcut } from '@/lib/platform';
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
  SlicePresetId,
  UserPreferences,
} from '@/lib/types';

const QUICK_PRESETS: readonly SlicePresetId[] = ['conservative', 'chatgpt', 'original'];

export function App() {
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [recent, setRecent] = useState<CaptureSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [capturing, setCapturing] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);

  const captureShortcut = formatShortcut('S', { alt: true, shift: true });

  useEffect(() => {
    let mounted = true;
    Promise.all([loadPreferences(), listCaptureSummaries()])
      .then(([loadedPrefs, summaries]) => {
        if (!mounted) return;
        setPrefs(loadedPrefs);
        setRecent(summaries.slice(0, 3));
      })
      .catch(() => {
        // Keep defaults on storage read failure.
      })
      .finally(() => {
        if (mounted) setLoadingList(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!capturing) return;
    const timer = window.setInterval(() => {
      void browser.runtime
        .sendMessage({ type: 'GET_CAPTURE_STATUS' })
        .then((res: RuntimeResponse | undefined) => {
          const progress: CaptureProgress | undefined = res && res.ok ? res.progress : undefined;
          if (progress?.message) {
            setProgressText(progress.message);
          }
        })
        .catch(() => undefined);
    }, 250);

    return () => window.clearInterval(timer);
  }, [capturing]);

  async function handleSelectPreset(preset: SlicePresetId) {
    setPrefs((prev) => ({ ...prev, defaultPreset: preset }));
    await savePreferences({ defaultPreset: preset });
  }

  async function handleCapture() {
    if (capturing) return;
    setErrorMessage(null);
    setCapturing(true);
    setProgressText('正在基于已渲染 HTML 生成长截图...');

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
        setErrorMessage(response?.error ?? '无法打开该截图工作台。');
        return;
      }
      window.close();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '无法打开该截图工作台。');
    }
  }

  return (
    <div className="w-[340px] p-4 text-sm select-none">
      <header className="mb-3.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
            <Scissors className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-base font-semibold leading-tight">DOMParcel</h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              网页长截图 · AI 高清切片 & PDF
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            {captureShortcut}
          </span>
          <button
            type="button"
            title="关于 DOMParcel"
            aria-label="关于 DOMParcel"
            onClick={() => setAboutOpen(true)}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-500 transition hover:border-indigo-400 hover:text-indigo-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-indigo-500 dark:hover:text-indigo-300"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      <div className="mb-3 rounded-xl border border-zinc-200/80 bg-white p-3 shadow-xs dark:border-zinc-800 dark:bg-zinc-900/80">
        <p className="mb-2.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
          先手动把网页滑到你想看的位置，确保图片加载完，再点下方按钮直接从 HTML 生成整张长截图。
        </p>

        <button
          type="button"
          disabled={capturing}
          onClick={() => void handleCapture()}
          className={cn(
            'flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold text-white transition',
            'bg-indigo-600 hover:bg-indigo-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65',
          )}
        >
          {capturing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{progressText || '正在渲染完整长图...'}</span>
            </>
          ) : (
            <>
              <Camera className="h-4 w-4" />
              <span>基于 HTML 生成长截图</span>
            </>
          )}
        </button>

        {errorMessage && (
          <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      <section className="mb-3.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
          <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
          <span>默认 AI 切片上限</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {QUICK_PRESETS.map((presetId) => {
            const config = SLICE_PRESETS.find((item) => item.id === presetId)!;
            const active = prefs.defaultPreset === presetId;
            return (
              <button
                key={presetId}
                type="button"
                onClick={() => void handleSelectPreset(presetId)}
                className={cn(
                  'h-8 cursor-pointer rounded-lg border px-2 text-center text-xs font-medium transition',
                  active
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700',
                )}
              >
                {config.shortLabel}
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
          <div className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            <span>最近截图</span>
          </div>
          <span className="text-[11px] font-normal text-zinc-400">
            自动保留 {CAPTURE_RETENTION_DAYS} 天
          </span>
        </div>
        {loadingList ? (
          <div className="rounded-lg border border-dashed border-zinc-200 px-3 py-3 text-center text-xs text-zinc-400 dark:border-zinc-800">
            读取记录中...
          </div>
        ) : recent.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-200 px-3 py-3 text-center text-xs text-zinc-400 dark:border-zinc-800">
            还没有本地截图，点上方按钮立即拍一张
          </div>
        ) : (
          <ul className="space-y-1.5">
            {recent.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => void handleOpenRecent(item.id)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-zinc-200/80 bg-white px-2.5 py-2 text-left transition hover:border-indigo-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-indigo-500"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-100">
                      {item.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      {item.pixelWidth} × {item.pixelHeight} px ·{' '}
                      {formatRelativeTime(item.capturedAt)}
                    </div>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} compact />
    </div>
  );
}
