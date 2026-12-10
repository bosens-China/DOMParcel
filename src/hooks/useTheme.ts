import { useEffect, useState } from 'react';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  PREFERENCES_STORAGE_KEY,
  savePreferences,
} from '@/lib/storage';
import type { ThemeMode, UserPreferences } from '@/lib/types';

function resolveAppliedTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyThemeToDocument(mode: ThemeMode): 'light' | 'dark' {
  const resolved = resolveAppliedTheme(mode);
  document.documentElement.classList.toggle('dark', resolved === 'dark');
  return resolved;
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeMode>(DEFAULT_PREFERENCES.theme);
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() =>
    resolveAppliedTheme(DEFAULT_PREFERENCES.theme),
  );

  useEffect(() => {
    let active = true;
    void loadPreferences().then((prefs) => {
      if (!active) return;
      setThemeState(prefs.theme);
      setResolvedTheme(applyThemeToDocument(prefs.theme));
    });

    const onStorageChange = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
      if (areaName !== 'local' || !(PREFERENCES_STORAGE_KEY in changes)) return;
      const nextPrefs = changes[PREFERENCES_STORAGE_KEY]?.newValue as
        Partial<UserPreferences> | undefined;
      if (nextPrefs?.theme) {
        setThemeState(nextPrefs.theme);
        setResolvedTheme(applyThemeToDocument(nextPrefs.theme));
      }
    };

    browser.storage.onChanged.addListener(onStorageChange);
    return () => {
      active = false;
      browser.storage.onChanged.removeListener(onStorageChange);
    };
  }, []);

  useEffect(() => {
    setResolvedTheme(applyThemeToDocument(theme));
    if (theme !== 'system') return;

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setResolvedTheme(applyThemeToDocument('system'));
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [theme]);

  async function setTheme(next: ThemeMode) {
    setThemeState(next);
    setResolvedTheme(applyThemeToDocument(next));
    await savePreferences({ theme: next });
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
