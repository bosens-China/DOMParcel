import { describe, expect, it } from 'vitest';
import { type CommandShortcutState, resolveCommandShortcut } from '@/hooks/useExtensionShortcuts';
import { formatRelativeTime, formatShortcut, isMacPlatform } from './platform';
import { CAPTURE_RETENTION_MS, isCaptureExpired } from './storage';

describe('platform & retention', () => {
  it('formats shortcuts according to macOS vs Windows/Linux conventions', () => {
    expect(isMacPlatform('MacIntel')).toBe(true);
    expect(isMacPlatform('Win32')).toBe(false);

    expect(formatShortcut('V', { mac: true })).toBe('⌘V');
    expect(formatShortcut('V', { mac: false })).toBe('Ctrl+V');
    expect(formatShortcut('S', { alt: true, shift: true, mac: true })).toBe('⌥⇧S');
    expect(formatShortcut('S', { alt: true, shift: true, mac: false })).toBe('Alt+Shift+S');
  });

  it('resolves browser command shortcuts and marks empty ones as unassigned', () => {
    const fallback: CommandShortcutState = { key: '⌥⇧S', assigned: true };

    expect(
      resolveCommandShortcut(
        [{ name: 'capture-full-page', shortcut: '⌥⇧S' }],
        'capture-full-page',
        fallback,
      ),
    ).toEqual({ key: '⌥⇧S', assigned: true });

    expect(
      resolveCommandShortcut(
        [{ name: 'capture-full-page', shortcut: '' }],
        'capture-full-page',
        fallback,
      ),
    ).toEqual({ key: null, assigned: false });

    expect(
      resolveCommandShortcut(
        [{ name: 'capture-full-page', shortcut: '   ' }],
        'capture-full-page',
        fallback,
      ),
    ).toEqual({ key: null, assigned: false });

    expect(resolveCommandShortcut([], 'capture-full-page', fallback)).toEqual(fallback);
  });

  it('enforces 7-day capture retention expiration boundary', () => {
    const now = 1_800_000_000_000;
    expect(isCaptureExpired(now - CAPTURE_RETENTION_MS + 1000, now)).toBe(false);
    expect(isCaptureExpired(now - CAPTURE_RETENTION_MS, now)).toBe(false);
    expect(isCaptureExpired(now - CAPTURE_RETENTION_MS - 1, now)).toBe(true);
  });

  it('formats relative capture timestamps clearly', () => {
    const now = 1_800_000_000_000;
    expect(formatRelativeTime(now - 10_000, now)).toBe('刚刚');
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe('5 分钟前');
    expect(formatRelativeTime(now - 3 * 3600_000, now)).toBe('3 小时前');
    expect(formatRelativeTime(now - 2 * 86_400_000, now)).toBe('2 天前');
  });
});
