export function isMacPlatform(overridePlatform?: string): boolean {
  if (overridePlatform !== undefined) {
    return /mac|iphone|ipad|ipod/i.test(overridePlatform);
  }
  if (typeof navigator === 'undefined') return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    navigator.userAgent;
  return /mac|iphone|ipad|ipod/i.test(platform);
}

export function formatShortcut(
  key: string,
  options?: { shift?: boolean; alt?: boolean; mac?: boolean },
): string {
  const mac = options?.mac ?? isMacPlatform();
  const parts: string[] = [];

  if (options?.alt) {
    parts.push(mac ? '⌥' : 'Alt');
  }
  if (options?.shift) {
    parts.push(mac ? '⇧' : 'Shift');
  }
  if (!options?.alt) {
    parts.push(mac ? '⌘' : 'Ctrl');
  }
  parts.push(key.toUpperCase());

  return mac ? parts.join('') : parts.join('+');
}

export function matchesPrimaryShortcut(
  event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>,
  targetKey: string,
  options?: { shift?: boolean; mac?: boolean },
): boolean {
  const mac = options?.mac ?? isMacPlatform();
  const primaryPressed = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!primaryPressed || event.altKey) return false;
  if (Boolean(options?.shift) !== event.shiftKey) return false;
  return event.key.toLowerCase() === targetKey.toLowerCase();
}

export function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function sanitizeFilename(raw: string, fallback = 'domparcel-capture'): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diffMs = Math.max(0, now - timestamp);
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  return `${days} 天前`;
}
