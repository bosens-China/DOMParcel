import { useEffect, useState } from 'react';
import { formatShortcut } from '@/lib/platform';

export function useCaptureShortcut(): string {
  const [shortcut, setShortcut] = useState(() => formatShortcut('S', { alt: true, shift: true }));

  useEffect(() => {
    let active = true;
    if (!browser.commands?.getAll) return;

    void browser.commands
      .getAll()
      .then((commands) => {
        if (!active) return;
        const found = commands.find((item) => item.name === 'capture-full-page');
        if (found?.shortcut) {
          setShortcut(found.shortcut);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  return shortcut;
}
