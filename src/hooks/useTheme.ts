import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  PREFERENCES_STORAGE_KEY,
  savePreferences,
} from '@/lib/storage';
import type { ThemeMode, UserPreferences } from '@/lib/types';

function readSystemDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeMode>(DEFAULT_PREFERENCES.theme);
  const [systemDark, setSystemDark] = useState<boolean>(readSystemDark);

  const resolvedTheme: 'light' | 'dark' =
    theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
  }, [resolvedTheme]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onMediaChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', onMediaChange);
    return () => media.removeEventListener('change', onMediaChange);
  }, []);

  useEffect(() => {
    let active = true;
    void loadPreferences()
      .then((prefs) => {
        if (active) setThemeState(prefs.theme);
      })
      .catch(() => undefined);

    const onStorageChange = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
      if (areaName !== 'local' || !(PREFERENCES_STORAGE_KEY in changes)) return;
      const nextPrefs = changes[PREFERENCES_STORAGE_KEY]?.newValue as
        Partial<UserPreferences> | undefined;
      if (nextPrefs?.theme) {
        setThemeState(nextPrefs.theme);
      }
    };

    browser.storage.onChanged.addListener(onStorageChange);
    return () => {
      active = false;
      browser.storage.onChanged.removeListener(onStorageChange);
    };
  }, []);

  async function setTheme(next: ThemeMode) {
    setThemeState(next);
    try {
      await savePreferences({ theme: next });
    } catch {
      toast.error('保存主题设置失败，请稍后重试。');
    }
  }

  async function toggleLightDark() {
    const next: ThemeMode = resolvedTheme === 'dark' ? 'light' : 'dark';
    await setTheme(next);
  }

  return {
    theme,
    resolvedTheme,
    setTheme,
    toggleLightDark,
  };
}
