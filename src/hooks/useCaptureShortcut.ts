import { useEffect, useState } from 'react';
import { formatShortcut } from '@/lib/platform';

export interface ExtensionShortcuts {
  capture: string;
  pasteSlices: string;
  pastePdf: string;
}

function defaultExtensionShortcuts(): ExtensionShortcuts {
  return {
    capture: formatShortcut('S', { alt: true, shift: true }),
    pasteSlices: formatShortcut('V', { alt: true, shift: true }),
    pastePdf: formatShortcut('P', { alt: true, shift: true }),
  };
}

function resolveCommandShortcut(
  commands: readonly { name?: string; shortcut?: string }[],
  name: string,
  fallback: string,
): string {
  const matched = commands.find((item) => item.name === name);
  if (!matched) return fallback;
  return matched.shortcut || '未设置';
}

export function useExtensionShortcuts(): ExtensionShortcuts {
  const [shortcuts, setShortcuts] = useState<ExtensionShortcuts>(defaultExtensionShortcuts);

  useEffect(() => {
    let active = true;
    if (!browser.commands?.getAll) return;

    void browser.commands
      .getAll()
      .then((commands) => {
        if (!active) return;
        setShortcuts((prev) => ({
          capture: resolveCommandShortcut(commands, 'capture-full-page', prev.capture),
          pasteSlices: resolveCommandShortcut(commands, 'paste-latest-slices', prev.pasteSlices),
          pastePdf: resolveCommandShortcut(commands, 'paste-latest-pdf', prev.pastePdf),
        }));
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  return shortcuts;
}

export function useCaptureShortcut(): string {
  return useExtensionShortcuts().capture;
}
