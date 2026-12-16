import type { PastePayloadMode } from '@/lib/paste-payload';
import { listCaptureSummaries } from '@/lib/storage';
import type { CaptureSummary } from '@/lib/types';

export const CONTEXT_MENU_CAPTURE_ID = 'domparcel-capture-full-page';
export const CONTEXT_MENU_SEP_PASTE_LATEST_ID = 'domparcel-sep-paste-latest';
export const CONTEXT_MENU_PASTE_LATEST_SLICES_ID = 'domparcel-paste-latest-slices';
export const CONTEXT_MENU_PASTE_LATEST_PDF_ID = 'domparcel-paste-latest-pdf';
export const CONTEXT_MENU_SEP_PASTE_HISTORY_ID = 'domparcel-sep-paste-history';
export const CONTEXT_MENU_PASTE_HISTORY_SLICES_ID = 'domparcel-paste-history-parent';
export const CONTEXT_MENU_PASTE_HISTORY_PDF_ID = 'domparcel-paste-history-pdf-parent';
export const CONTEXT_MENU_HISTORY_SLICES_PREFIX = 'domparcel-paste-history:';
export const CONTEXT_MENU_HISTORY_PDF_PREFIX = 'domparcel-paste-history-pdf:';
export const CONTEXT_MENU_HISTORY_LIMIT = 5;

const HTTP_PATTERNS = ['http://*/*', 'https://*/*'];
const CAPTURE_CONTEXTS = ['page', 'frame', 'selection', 'link', 'image', 'editable'] as const;
const PASTE_CONTEXTS = ['editable', 'page'] as const;

export type ContextMenuCreateProperties = Parameters<typeof browser.contextMenus.create>[0];

export type ContextMenuAction =
  { kind: 'capture' } | { kind: 'paste'; mode: PastePayloadMode; captureId?: string };

let menuSetupChain: Promise<void> = Promise.resolve();

function createContextMenuItem(properties: ContextMenuCreateProperties): Promise<void> {
  return new Promise((resolve, reject) => {
    browser.contextMenus.create(properties, () => {
      const err = browser.runtime.lastError;
      if (err) {
        reject(new Error(err.message || '创建右键菜单项失败'));
        return;
      }
      resolve();
    });
  });
}

/**
 * 规整右键菜单标题：压缩空白、按字数截断，并转义 Chrome 菜单快捷键前缀 "&"。
 */
export function formatContextMenuTitle(raw: string, maxChars = 18): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim() || '未命名网页';
  const chars = Array.from(collapsed);
  const clipped = chars.length > maxChars ? `${chars.slice(0, maxChars).join('')}…` : collapsed;
  return clipped.replaceAll('&', '&&');
}

export function formatShortTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${month}/${day} ${hour}:${minute}`;
}

export function parseContextMenuAction(menuItemId: string | number): ContextMenuAction | null {
  if (typeof menuItemId !== 'string') return null;

  if (menuItemId === CONTEXT_MENU_CAPTURE_ID) {
    return { kind: 'capture' };
  }
  if (menuItemId === CONTEXT_MENU_PASTE_LATEST_SLICES_ID) {
    return { kind: 'paste', mode: 'slices' };
  }
  if (menuItemId === CONTEXT_MENU_PASTE_LATEST_PDF_ID) {
    return { kind: 'paste', mode: 'pdf' };
  }
  if (menuItemId.startsWith(CONTEXT_MENU_HISTORY_SLICES_PREFIX)) {
    const captureId = menuItemId.slice(CONTEXT_MENU_HISTORY_SLICES_PREFIX.length);
    return captureId.length > 0 ? { kind: 'paste', mode: 'slices', captureId } : null;
  }
  if (menuItemId.startsWith(CONTEXT_MENU_HISTORY_PDF_PREFIX)) {
    const captureId = menuItemId.slice(CONTEXT_MENU_HISTORY_PDF_PREFIX.length);
    return captureId.length > 0 ? { kind: 'paste', mode: 'pdf', captureId } : null;
  }

  return null;
}

/**
 * 按「生成长图 / 粘贴最近（切片、PDF）/ 粘贴历史（切片、PDF）」三段构建右键菜单结构，
 * 分割线仅绑定与粘贴项相同的上下文，避免在链接或图片右键时出现多余尾部分割线。
 */
export function buildContextMenuSpecs(
  summaries: readonly Pick<CaptureSummary, 'id' | 'title' | 'capturedAt'>[],
): ContextMenuCreateProperties[] {
  const latest = summaries[0];
  const hasCaptures = Boolean(latest);
  const latestTitle = latest ? formatContextMenuTitle(latest.title, 14) : '';

  const specs: ContextMenuCreateProperties[] = [
    {
      id: CONTEXT_MENU_CAPTURE_ID,
      title: '生成当前网页长图',
      contexts: [...CAPTURE_CONTEXTS],
      documentUrlPatterns: HTTP_PATTERNS,
    },
    {
      id: CONTEXT_MENU_SEP_PASTE_LATEST_ID,
      type: 'separator',
      contexts: [...PASTE_CONTEXTS],
      documentUrlPatterns: HTTP_PATTERNS,
    },
    {
      id: CONTEXT_MENU_PASTE_LATEST_SLICES_ID,
      title: hasCaptures ? `粘贴最近切片 · ${latestTitle}` : '粘贴最近切片（暂无长图）',
      enabled: hasCaptures,
      contexts: [...PASTE_CONTEXTS],
      documentUrlPatterns: HTTP_PATTERNS,
    },
    {
      id: CONTEXT_MENU_PASTE_LATEST_PDF_ID,
      title: hasCaptures ? `粘贴最近 PDF · ${latestTitle}` : '粘贴最近 PDF（暂无长图）',
      enabled: hasCaptures,
      contexts: [...PASTE_CONTEXTS],
      documentUrlPatterns: HTTP_PATTERNS,
    },
    {
      id: CONTEXT_MENU_SEP_PASTE_HISTORY_ID,
      type: 'separator',
      contexts: [...PASTE_CONTEXTS],
      documentUrlPatterns: HTTP_PATTERNS,
    },
    {
      id: CONTEXT_MENU_PASTE_HISTORY_SLICES_ID,
      title: hasCaptures ? '粘贴历史长图切片' : '粘贴历史长图切片（暂无长图）',
      enabled: hasCaptures,
      contexts: [...PASTE_CONTEXTS],
      documentUrlPatterns: HTTP_PATTERNS,
    },
    {
      id: CONTEXT_MENU_PASTE_HISTORY_PDF_ID,
      title: hasCaptures ? '粘贴历史长图 PDF' : '粘贴历史长图 PDF（暂无长图）',
      enabled: hasCaptures,
      contexts: [...PASTE_CONTEXTS],
      documentUrlPatterns: HTTP_PATTERNS,
    },
  ];

  const formattedItems = summaries.map((item, i) => ({
    id: item.id,
    title: `${i + 1}. ${formatContextMenuTitle(item.title, 18)} · ${formatShortTimestamp(item.capturedAt)}`,
  }));

  for (const item of formattedItems) {
    specs.push({
      id: `${CONTEXT_MENU_HISTORY_SLICES_PREFIX}${item.id}`,
      parentId: CONTEXT_MENU_PASTE_HISTORY_SLICES_ID,
      title: item.title,
      contexts: [...PASTE_CONTEXTS],
      documentUrlPatterns: HTTP_PATTERNS,
    });
  }

  for (const item of formattedItems) {
    specs.push({
      id: `${CONTEXT_MENU_HISTORY_PDF_PREFIX}${item.id}`,
      parentId: CONTEXT_MENU_PASTE_HISTORY_PDF_ID,
      title: item.title,
      contexts: [...PASTE_CONTEXTS],
      documentUrlPatterns: HTTP_PATTERNS,
    });
  }

  return specs;
}

export function refreshContextMenus(): Promise<void> {
  const task = menuSetupChain.then(async () => {
    const summaries = await listCaptureSummaries(CONTEXT_MENU_HISTORY_LIMIT).catch(() => []);
    const specs = buildContextMenuSpecs(summaries);

    await browser.contextMenus.removeAll();
    for (const spec of specs) {
      await createContextMenuItem(spec);
    }
  });

  menuSetupChain = task.catch((err) => {
    console.error('[DOMParcel] Failed to refresh context menus:', err);
  });
  return task;
}
