import { useEffect, useState } from 'react';
import type { RuntimeResponse } from '@/lib/types';

export type CommandShortcutState =
  | {
      /** Chrome 实际绑定的快捷键 */
      key: string;
      /** 已在浏览器中成功绑定 */
      assigned: true;
    }
  | {
      /** 浏览器未自动分配快捷键 */
      key: null;
      /** 未绑定 */
      assigned: false;
    };

export interface ExtensionShortcuts {
  /** 是否已完成首次浏览器快捷键读取 */
  loaded: boolean;
  capture: CommandShortcutState;
  pasteSlices: CommandShortcutState;
  pastePdf: CommandShortcutState;
}

export const CHROME_SHORTCUTS_URL = 'chrome://extensions/shortcuts';

function initialExtensionShortcuts(loaded: boolean): ExtensionShortcuts {
  return {
    loaded,
    capture: { key: null, assigned: false },
    pasteSlices: { key: null, assigned: false },
    pastePdf: { key: null, assigned: false },
  };
}

function isSameShortcutState(a: CommandShortcutState, b: CommandShortcutState): boolean {
  return a.assigned === b.assigned && a.key === b.key;
}

export function resolveCommandShortcut(
  commands: readonly { name?: string; shortcut?: string }[],
  name: string,
  fallback: CommandShortcutState,
): CommandShortcutState {
  const matched = commands.find((item) => item.name === name);
  if (!matched) return fallback;
  const trimmed = matched.shortcut?.trim();
  return trimmed ? { key: trimmed, assigned: true } : { key: null, assigned: false };
}

export async function openShortcutsSettings(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  try {
    const response = (await browser.runtime.sendMessage({
      type: 'OPEN_SHORTCUTS_SETTINGS',
    })) as RuntimeResponse | undefined;
    if (!response?.ok) {
      return {
        ok: false,
        error: response?.error ?? `无法自动跳转，请手动在地址栏打开 ${CHROME_SHORTCUTS_URL}`,
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: `无法自动跳转，请手动在地址栏打开 ${CHROME_SHORTCUTS_URL}`,
    };
  }
}

export function useExtensionShortcuts(): ExtensionShortcuts {
  const [shortcuts, setShortcuts] = useState<ExtensionShortcuts>(() =>
    initialExtensionShortcuts(!browser.commands?.getAll),
  );

  useEffect(() => {
    if (!browser.commands?.getAll) return;
    let active = true;

    const refresh = () => {
      void browser.commands
        .getAll()
        .then((commands) => {
          if (!active) return;
          setShortcuts((prev) => {
            const capture = resolveCommandShortcut(commands, 'capture-full-page', prev.capture);
            const pasteSlices = resolveCommandShortcut(
              commands,
              'paste-latest-slices',
              prev.pasteSlices,
            );
            const pastePdf = resolveCommandShortcut(commands, 'paste-latest-pdf', prev.pastePdf);
            if (
              prev.loaded &&
              isSameShortcutState(prev.capture, capture) &&
              isSameShortcutState(prev.pasteSlices, pasteSlices) &&
              isSameShortcutState(prev.pastePdf, pastePdf)
            ) {
              return prev;
            }
            return { loaded: true, capture, pasteSlices, pastePdf };
          });
        })
        .catch(() => {
          if (!active) return;
          setShortcuts((prev) => (prev.loaded ? prev : { ...prev, loaded: true }));
        });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    };

    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  return shortcuts;
}
