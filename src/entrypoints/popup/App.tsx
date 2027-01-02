import { useEffect, useState } from 'react';
import { useInterval } from 'ahooks';
import { openShortcutsSettings, useExtensionShortcuts } from '@/hooks/useExtensionShortcuts';
import { useTheme } from '@/hooks/useTheme';
import { DEFAULT_PREFERENCES, loadPreferences, savePreferences } from '@/lib/storage';
import type {
  BackgroundBroadcastMessage,
  BatchCaptureState,
  CapturableTabInfo,
  CaptureProgress,
  RuntimeResponse,
  SettingsTabId,
  SlicePresetId,
  UserPreferences,
} from '@/lib/types';
import { BatchTabPicker } from './BatchTabPicker';
import { CaptureActionSection } from './CaptureActionSection';
import { PopupHeader } from './PopupHeader';
import { QuickPresetSection } from './QuickPresetSection';
import { RecentCapturesSection } from './RecentCapturesSection';

const EMPTY_BATCH_STATE: BatchCaptureState = {
  batchId: null,
  createdAt: null,
  status: 'idle',
  items: [],
};

export function App() {
  const { resolvedTheme, toggleLightDark } = useTheme();
  const shortcuts = useExtensionShortcuts();

  const [view, setView] = useState<'main' | 'batch-picker'>('main');
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [capturableTabs, setCapturableTabs] = useState<CapturableTabInfo[]>([]);
  const [tabsLoaded, setTabsLoaded] = useState(false);
  const [batchState, setBatchState] = useState<BatchCaptureState>(EMPTY_BATCH_STATE);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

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
          setProgressText(res.progress.message ?? '');
        }
      })
      .catch(() => undefined);

    void browser.runtime
      .sendMessage({ type: 'LIST_CAPTURABLE_TABS' })
      .then((res: RuntimeResponse | undefined) => {
        if (!mounted || !res?.ok || !Array.isArray(res.tabs)) return;
        setCapturableTabs(res.tabs);
        setTabsLoaded(true);
      })
      .catch(() => undefined);

    void browser.runtime
      .sendMessage({ type: 'GET_BATCH_STATE' })
      .then((res: RuntimeResponse | undefined) => {
        if (!mounted || !res?.ok || !res.batchState) return;
        setBatchState(res.batchState);
      })
      .catch(() => undefined);

    const handleRuntimeMessage = (message: unknown) => {
      if (!message || typeof message !== 'object' || !('type' in message)) return;
      const msg = message as BackgroundBroadcastMessage;
      if (msg.type === 'BATCH_STATE_UPDATED') {
        setBatchState(msg.state);
      } else if (msg.type === 'CAPTURES_CHANGED') {
        setHistoryRefreshKey((key) => key + 1);
      }
    };

    browser.runtime.onMessage.addListener(handleRuntimeMessage);

    return () => {
      mounted = false;
      browser.runtime.onMessage.removeListener(handleRuntimeMessage);
    };
  }, []);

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
            setHistoryRefreshKey((key) => key + 1);
          } else if (progress.status === 'error') {
            setCapturing(false);
            setProgressText('');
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
    setProgressText('');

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

  async function handleOpenBatchPicker() {
    setErrorMessage(null);
    setView('batch-picker');
    try {
      const res = (await browser.runtime.sendMessage({
        type: 'LIST_CAPTURABLE_TABS',
      })) as RuntimeResponse | undefined;
      if (res?.ok && Array.isArray(res.tabs)) {
        setCapturableTabs(res.tabs);
        setTabsLoaded(true);
      }
    } catch {
      // 保留当前已获取的标签页列表
    }
  }

  async function handleStartBatch(tabIds: number[]): Promise<string | null> {
    setErrorMessage(null);
    try {
      const response = (await browser.runtime.sendMessage({
        type: 'START_BATCH_CAPTURE',
        tabIds,
      })) as RuntimeResponse | undefined;

      if (!response?.ok) {
        return response?.error ?? '启动批量生成失败，请重试。';
      }

      if (response.batchState) {
        setBatchState(response.batchState);
      }
      setView('main');
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : '启动批量生成失败，请重试。';
    }
  }

  async function handleOpenWorkbench(captureId?: string) {
    setErrorMessage(null);
    try {
      const response = (await browser.runtime.sendMessage({
        type: 'OPEN_WORKBENCH',
        ...(captureId ? { captureId } : {}),
        focus: true,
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

  const isBatchRunning = batchState.status === 'running';
  const activeTabCapturable = !tabsLoaded || capturableTabs.some((tab) => tab.active);
  const trimmedProgress = progressText.trim();
  const detailedProgress =
    capturing && trimmedProgress.length > 0 && trimmedProgress !== '生成中…'
      ? trimmedProgress
      : null;
  const showBatchPicker = view === 'batch-picker' && !isBatchRunning;

  return (
    <div className="w-[332px] bg-background text-sm text-foreground select-none">
      <PopupHeader
        resolvedTheme={resolvedTheme}
        onToggleTheme={() => void toggleLightDark()}
        onOpenSettings={(tab) => void handleOpenSettings(tab)}
      />

      {showBatchPicker ? (
        <BatchTabPicker
          tabs={capturableTabs}
          onBack={() => setView('main')}
          onStartBatch={handleStartBatch}
        />
      ) : (
        <div className="flex flex-col gap-3.5 p-3.5">
          <CaptureActionSection
            batchState={batchState}
            capturing={capturing}
            detailedProgress={detailedProgress}
            activeTabCapturable={activeTabCapturable}
            capturableTabCount={capturableTabs.length}
            errorMessage={errorMessage}
            shortcuts={shortcuts}
            onCapture={() => void handleCapture()}
            onOpenBatchPicker={() => void handleOpenBatchPicker()}
            onOpenWorkbench={() => void handleOpenWorkbench()}
            onOpenShortcutsSettings={() => void handleOpenShortcutsSettings()}
          />

          <QuickPresetSection
            prefs={prefs}
            onSelectPreset={(preset) => void handleSelectPreset(preset)}
            onOpenSettings={() => void handleOpenSettings('general')}
          />

          <RecentCapturesSection
            refreshKey={historyRefreshKey}
            onOpenRecent={(captureId) => void handleOpenWorkbench(captureId)}
          />
        </div>
      )}
    </div>
  );
}
