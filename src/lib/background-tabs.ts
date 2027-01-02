import { assertCapturableUrl, isSafeHttpUrl } from '@/lib/html-capture-utils';
import type {
  BackgroundBroadcastMessage,
  CapturableTabInfo,
  SettingsTabId,
  WorkbenchOpenReason,
} from '@/lib/types';

export const CHROME_SHORTCUTS_URL = 'chrome://extensions/shortcuts';

const SHORTCUTS_TAB_URL_PATTERN =
  /^(?:chrome|edge|brave):\/\/extensions\/shortcuts\/?(?:[?#].*)?$/i;

export function isCapturableTabUrl(url: string | undefined): boolean {
  if (!isSafeHttpUrl(url)) return false;
  try {
    assertCapturableUrl(url);
    return true;
  } catch {
    return false;
  }
}

export function formatCaptureError(error: unknown): string {
  const raw = error instanceof Error ? error.message : '';
  if (/cannot access|extensions gallery|restricted|missing host permission/i.test(raw)) {
    return '当前页面受浏览器安全策略限制，无法生成长图，请切换到普通网页后再试。';
  }
  if (/receiving end does not exist|could not establish connection/i.test(raw)) {
    return '页面尚未就绪或已刷新，请稍后重试。';
  }
  if (/no tab with id/i.test(raw)) {
    return '标签页已关闭，无法截取。';
  }
  return raw || '生成长图失败，请重试。';
}

export function broadcastBackgroundMessage(message: BackgroundBroadcastMessage): void {
  try {
    const result = browser.runtime.sendMessage(message);
    if (result && typeof (result as Promise<unknown>).catch === 'function') {
      void (result as Promise<unknown>).catch(() => undefined);
    }
  } catch {
    // 无监听页面时静默忽略
  }
}

export async function listCapturableTabsInCurrentWindow(): Promise<CapturableTabInfo[]> {
  const tabs = await browser.tabs.query({ currentWindow: true });
  const result: CapturableTabInfo[] = [];

  for (const tab of tabs) {
    if (typeof tab.id !== 'number' || !isCapturableTabUrl(tab.url)) {
      continue;
    }
    const url = tab.url!;
    result.push({
      id: tab.id,
      title: tab.title?.trim() || url,
      url,
      ...(tab.favIconUrl ? { favIconUrl: tab.favIconUrl } : {}),
      active: Boolean(tab.active),
      highlighted: Boolean(tab.highlighted),
      discarded: Boolean(tab.discarded),
    });
  }

  return result;
}

export async function openOrFocusWorkbench(
  captureId?: string,
  options?: { reason?: WorkbenchOpenReason; focus?: boolean },
): Promise<void> {
  const basePrefix = browser.runtime.getURL('/workbench.html');
  const targetUrl = captureId
    ? browser.runtime.getURL(`/workbench.html?id=${encodeURIComponent(captureId)}`)
    : basePrefix;
  const shouldFocus = options?.focus ?? true;
  const reason: WorkbenchOpenReason = options?.reason ?? 'manual';

  const existingTabs = await browser.tabs.query({});
  const matched = existingTabs.find((item) => item.url?.startsWith(basePrefix));

  if (matched?.id !== undefined) {
    let messaged = false;
    if (!matched.discarded) {
      try {
        const ack = (await browser.runtime.sendMessage({
          type: 'WORKBENCH_SELECT_CAPTURE',
          captureId,
          reason,
        } satisfies BackgroundBroadcastMessage)) as
          { ok?: boolean; handledBy?: string } | undefined;
        messaged = Boolean(ack?.ok && ack.handledBy === 'workbench');
      } catch {
        messaged = false;
      }
    }

    if (!messaged && (matched.discarded || reason !== 'batch-complete')) {
      await browser.tabs.update(matched.id, { url: targetUrl, active: shouldFocus });
    } else if (shouldFocus) {
      await browser.tabs.update(matched.id, { active: true });
    }

    if (shouldFocus && matched.windowId !== undefined) {
      await browser.windows.update(matched.windowId, { focused: true }).catch(() => undefined);
    }
    return;
  }

  await browser.tabs.create({ url: targetUrl, active: shouldFocus });
}

export async function openSettingsTab(tab: SettingsTabId = 'general'): Promise<void> {
  const targetUrl = browser.runtime.getURL(`/settings.html?tab=${encodeURIComponent(tab)}`);
  const basePrefix = browser.runtime.getURL('/settings.html');
  const existingTabs = await browser.tabs.query({});
  const matched = existingTabs.find((item) => item.url?.startsWith(basePrefix));

  if (matched?.id !== undefined) {
    await browser.tabs.update(matched.id, { url: targetUrl, active: true });
    if (matched.windowId !== undefined) {
      await browser.windows.update(matched.windowId, { focused: true });
    }
    return;
  }

  await browser.tabs.create({ url: targetUrl });
}

export async function openShortcutsSettingsTab(): Promise<void> {
  const existingTabs = await browser.tabs.query({});
  const matched = existingTabs.find(
    (item) => typeof item.url === 'string' && SHORTCUTS_TAB_URL_PATTERN.test(item.url),
  );

  if (matched?.id !== undefined) {
    await browser.tabs.update(matched.id, { active: true });
    if (matched.windowId !== undefined) {
      await browser.windows.update(matched.windowId, { focused: true });
    }
    return;
  }

  await browser.tabs.create({ url: CHROME_SHORTCUTS_URL });
}
