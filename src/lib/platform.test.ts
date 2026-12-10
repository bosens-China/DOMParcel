import { describe, expect, it } from 'vitest';
import {
  formatRelativeTime,
  formatShortcut,
  isMacPlatform,
  matchesPrimaryShortcut,
} from './platform';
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

  it('matches primary keyboard shortcuts cleanly per platform', () => {
    const macEvent = { key: 'e', metaKey: true, ctrlKey: false, altKey: false, shiftKey: false };
    const winEvent = { key: 'E', metaKey: false, ctrlKey: true, altKey: false, shiftKey: false };

    expect(matchesPrimaryShortcut(macEvent, 'e', { mac: true })).toBe(true);
    expect(matchesPrimaryShortcut(macEvent, 'e', { mac: false })).toBe(false);
    expect(matchesPrimaryShortcut(winEvent, 'e', { mac: false })).toBe(true);
    expect(matchesPrimaryShortcut(winEvent, 'e', { mac: true })).toBe(false);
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
