import {
  computeContextMenuHistoryLimit,
  formatShortCaptureTitle,
  resolveActiveMergedBatch,
} from '@/lib/capture-ordering';
import type { PastePayloadMode } from '@/lib/paste-payload';
import {
  listCaptureSummaries,
  loadPinnedMergedBatchId,
  savePinnedMergedBatchId,
} from '@/lib/storage';
import type { CaptureSummary } from '@/lib/types';

export const CONTEXT_MENU_CAPTURE_ID = 'domparcel-capture-full-page';
export const CONTEXT_MENU_SEP_PASTE_LATEST_ID = 'domparcel-sep-paste-latest';
export const CONTEXT_MENU_PASTE_LATEST_SLICES_ID = 'domparcel-paste-latest-slices';
export const CONTEXT_MENU_PASTE_LATEST_PDF_ID = 'domparcel-paste-latest-pdf';
export const CONTEXT_MENU_PASTE_BATCH_PDF_PREFIX = 'domparcel-paste-batch-pdf:';
export const CONTEXT_MENU_SEP_PASTE_HISTORY_ID = 'domparcel-sep-paste-history';
export const CONTEXT_MENU_PASTE_HISTORY_SLICES_ID = 'domparcel-paste-history-parent';
export const CONTEXT_MENU_PASTE_HISTORY_PDF_ID = 'domparcel-paste-history-pdf-parent';
export const CONTEXT_MENU_HISTORY_SLICES_PREFIX = 'domparcel-paste-history:';
export const CONTEXT_MENU_HISTORY_PDF_PREFIX = 'domparcel-paste-history-pdf:';
export const CONTEXT_MENU_HISTORY_MIN_LIMIT = 5;
export const CONTEXT_MENU_HISTORY_MAX_LIMIT = 25;
export const CONTEXT_MENU_HISTORY_LIMIT = CONTEXT_MENU_HISTORY_MIN_LIMIT;

const HTTP_PATTERNS = ['http://*/*', 'https://*/*'];
const CAPTURE_CONTEXTS = ['page', 'frame', 'selection', 'link', 'image', 'editable'] as const;
const PASTE_CONTEXTS = ['editable', 'page'] as const;

export type ContextMenuCreateProperties = Parameters<typeof browser.contextMenus.create>[0];

export type ContextMenuAction =
  | { kind: 'capture' }
  | { kind: 'paste'; mode: PastePayloadMode; captureId?: string }
  | { kind: 'paste-batch-pdf'; batchId: string };

export type ContextMenuSummaryInput = Pick<
  CaptureSummary,
  'id' | 'title' | 'capturedAt' | 'batchId' | 'batchIndex' | 'batchCreatedAt'
>;

export interface ContextMenuBatchInput {
  batchId: string;
  count: number;
  isPinned?: boolean;
}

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
  return formatShortCaptureTitle(raw, maxChars).replaceAll('&', '&&');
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
  if (menuItemId.startsWith(CONTEXT_MENU_PASTE_BATCH_PDF_PREFIX)) {
    const batchId = menuItemId.slice(CONTEXT_MENU_PASTE_BATCH_PDF_PREFIX.length);
    return batchId.length > 0 ? { kind: 'paste-batch-pdf', batchId } : null;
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
 * 按「生成当前网页长图 / 粘贴最近（切片、PDF、可选批次合并 PDF）/ 粘贴历史（切片、PDF）」构建右键菜单，
 * 分割线仅绑定与粘贴项相同的上下文，避免在链接或图片右键时出现多余尾部分割线。
 */
export function buildContextMenuSpecs(
  summaries: readonly ContextMenuSummaryInput[],
  explicitLatestBatch?: ContextMenuBatchInput | null,
): ContextMenuCreateProperties[] {
  const latest = summaries[0];
  const hasCaptures = Boolean(latest);
  const latestTitle = latest ? formatContextMenuTitle(latest.title, 14) : '';

  const resolvedBatch: ContextMenuBatchInput | null =
    explicitLatestBatch !== undefined
      ? explicitLatestBatch
      : (() => {
          const detected = resolveActiveMergedBatch(summaries, null, 2);
          return detected
            ? {
                batchId: detected.batchId,
                count: detected.items.length,
                isPinned: detected.isPinned,
              }
            : null;
        })();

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
  ];

  if (resolvedBatch && resolvedBatch.count >= 2) {
    const labelPrefix = resolvedBatch.isPinned ? '粘贴已选批次合并 PDF' : '粘贴最近批次合并 PDF';
    specs.push({
      id: `${CONTEXT_MENU_PASTE_BATCH_PDF_PREFIX}${resolvedBatch.batchId}`,
      title: `${labelPrefix}（${resolvedBatch.count} 个网页）`,
      enabled: true,
      contexts: [...PASTE_CONTEXTS],
      documentUrlPatterns: HTTP_PATTERNS,
    });
  }

  specs.push(
    {
      id: CONTEXT_MENU_SEP_PASTE_HISTORY_ID,
      type: 'separator',
      contexts: [...PASTE_CONTEXTS],
      documentUrlPatterns: HTTP_PATTERNS,
    },
    {
      id: CONTEXT_MENU_PASTE_HISTORY_SLICES_ID,
      title: hasCaptures ? '粘贴历史切片' : '粘贴历史切片（暂无长图）',
      enabled: hasCaptures,
      contexts: [...PASTE_CONTEXTS],
      documentUrlPatterns: HTTP_PATTERNS,
    },
    {
      id: CONTEXT_MENU_PASTE_HISTORY_PDF_ID,
      title: hasCaptures ? '粘贴历史 PDF' : '粘贴历史 PDF（暂无长图）',
      enabled: hasCaptures,
      contexts: [...PASTE_CONTEXTS],
      documentUrlPatterns: HTTP_PATTERNS,
    },
  );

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
    const [allSummaries, pinnedBatchId] = await Promise.all([
      listCaptureSummaries().catch(() => []),
      loadPinnedMergedBatchId().catch(() => null),
    ]);
    const activeBatch = resolveActiveMergedBatch(allSummaries, pinnedBatchId, 2);
    if (pinnedBatchId && (!activeBatch || !activeBatch.isPinned)) {
      void savePinnedMergedBatchId(null).catch(() => undefined);
    }

    const limit = computeContextMenuHistoryLimit(
      allSummaries,
      CONTEXT_MENU_HISTORY_MIN_LIMIT,
      CONTEXT_MENU_HISTORY_MAX_LIMIT,
    );
    const visibleSummaries = allSummaries.slice(0, limit);
    const mergedBatchSpec: ContextMenuBatchInput | null = activeBatch
      ? {
          batchId: activeBatch.batchId,
          count: activeBatch.items.length,
          isPinned: activeBatch.isPinned,
        }
      : null;

    const specs = buildContextMenuSpecs(visibleSummaries, mergedBatchSpec);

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
