import { assertCapturableUrl, bytesToBase64 } from '@/lib/html-capture-utils';
import { isValidImageExportFormat } from '@/lib/image-format';
import type { InjectFilesResult } from '@/lib/paste-injector';
import {
  buildPasteSlicesForCapture,
  resolvePastePlan,
  type PasteFilePayload,
} from '@/lib/paste-payload';
import {
  getCapture,
  getLatestCapture,
  listCaptureSummaries,
  loadPreferences,
  loadSlicePlan,
} from '@/lib/storage';
import type { ImageExportFormat } from '@/lib/types';

export const CONTEXT_MENU_CAPTURE_ID = 'domparcel-capture-full-page';
export const CONTEXT_MENU_PASTE_LATEST_ID = 'domparcel-paste-latest-slices';
export const CONTEXT_MENU_PASTE_HISTORY_ID = 'domparcel-paste-history-parent';
export const CONTEXT_MENU_HISTORY_ITEM_PREFIX = 'domparcel-paste-history:';
export const CONTEXT_MENU_HISTORY_LIMIT = 5;

const PASTE_PACKET_BYTES = 1_500_000;
const PASTE_STREAM_TIMEOUT_MS = 25_000;
const LOADING_TOAST_MAX_MS = 30_000;
const HTTP_PATTERNS = ['http://*/*', 'https://*/*'];

let menuSetupChain: Promise<void> = Promise.resolve();
let isPasting = false;

function createContextMenuItem(
  properties: Parameters<typeof browser.contextMenus.create>[0],
): Promise<void> {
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

export function parseHistoryMenuCaptureId(menuItemId: string | number): string | null {
  if (typeof menuItemId !== 'string') return null;
  if (!menuItemId.startsWith(CONTEXT_MENU_HISTORY_ITEM_PREFIX)) return null;
  const captureId = menuItemId.slice(CONTEXT_MENU_HISTORY_ITEM_PREFIX.length);
  return captureId.length > 0 ? captureId : null;
}

export function refreshContextMenus(): Promise<void> {
  const task = menuSetupChain.then(async () => {
    const summaries = await listCaptureSummaries(CONTEXT_MENU_HISTORY_LIMIT).catch(() => []);
    const latest = summaries[0];
    const hasCaptures = Boolean(latest);

    await browser.contextMenus.removeAll();

    await createContextMenuItem({
      id: CONTEXT_MENU_CAPTURE_ID,
      title: '生成当前网页长图',
      contexts: ['page', 'frame', 'selection', 'link', 'image', 'editable'],
      documentUrlPatterns: HTTP_PATTERNS,
    });

    await createContextMenuItem({
      id: CONTEXT_MENU_PASTE_LATEST_ID,
      title: latest
        ? `粘贴最近长图切片（${formatContextMenuTitle(latest.title, 14)}）`
        : '粘贴最近长图切片（暂无截图）',
      enabled: hasCaptures,
      contexts: ['editable', 'page'],
      documentUrlPatterns: HTTP_PATTERNS,
    });

    await createContextMenuItem({
      id: CONTEXT_MENU_PASTE_HISTORY_ID,
      title: hasCaptures ? '粘贴历史长图切片' : '粘贴历史长图切片（暂无截图）',
      enabled: hasCaptures,
      contexts: ['editable', 'page'],
      documentUrlPatterns: HTTP_PATTERNS,
    });

    for (let i = 0; i < summaries.length; i += 1) {
      const item = summaries[i]!;
      const label = formatContextMenuTitle(item.title, 18);
      const timeText = formatShortTimestamp(item.capturedAt);
      await createContextMenuItem({
        id: `${CONTEXT_MENU_HISTORY_ITEM_PREFIX}${item.id}`,
        parentId: CONTEXT_MENU_PASTE_HISTORY_ID,
        title: `${i + 1}. ${label}（${timeText}）`,
        contexts: ['editable', 'page'],
        documentUrlPatterns: HTTP_PATTERNS,
      });
    }
  });

  menuSetupChain = task.catch((err) => {
    console.error('[DOMParcel] Failed to refresh context menus:', err);
  });
  return task;
}

async function ensurePasteTargetReady(tabId: number): Promise<void> {
  await browser.scripting.executeScript({
    target: { tabId },
    files: ['/paste-target.js'],
  });
}

export async function notifyTabToast(
  tabId: number,
  text: string,
  tone: 'info' | 'success' | 'error',
  durationMs = 3200,
): Promise<void> {
  try {
    await ensurePasteTargetReady(tabId);
    await browser.tabs.sendMessage(tabId, {
      type: 'DOMPARCEL_PAGE_TOAST',
      text,
      tone,
      durationMs,
    });
  } catch {
    // 受限页面或已关闭标签页静默忽略提示
  }
}

function streamFilesToTab(
  tabId: number,
  files: readonly PasteFilePayload[],
): Promise<InjectFilesResult> {
  return new Promise((resolve) => {
    const port = browser.tabs.connect(tabId, { name: 'domparcel-paste-files' });
    let settled = false;

    const timer = setTimeout(() => {
      finish({ ok: false, error: '粘贴响应超时，请刷新目标网页后重试。' });
    }, PASTE_STREAM_TIMEOUT_MS);

    const finish = (result: InjectFilesResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        port.disconnect();
      } catch {
        // 忽略已断开端口的重复关闭
      }
      resolve(result);
    };

    port.onMessage.addListener((raw: unknown) => {
      if (settled || !raw || typeof raw !== 'object') return;
      const msg = raw as Partial<InjectFilesResult>;
      if (msg.ok === true && msg.method && typeof msg.count === 'number') {
        finish({ ok: true, method: msg.method, count: msg.count });
      } else {
        finish({
          ok: false,
          error:
            'error' in msg && typeof msg.error === 'string'
              ? msg.error
              : '粘贴长图切片到输入框失败，请重试。',
        });
      }
    });

    port.onDisconnect.addListener(() => {
      if (!settled) {
        finish({ ok: false, error: '与目标页面的连接意外中断，请刷新页面后重试。' });
      }
    });

    try {
      for (const file of files) {
        port.postMessage({
          kind: 'file-start',
          name: file.name,
          mimeType: file.mimeType,
        });

        const { bytes } = file;
        for (let offset = 0; offset < bytes.length; offset += PASTE_PACKET_BYTES) {
          const slice = bytes.subarray(offset, Math.min(bytes.length, offset + PASTE_PACKET_BYTES));
          port.postMessage({
            kind: 'file-chunk',
            base64: bytesToBase64(slice),
          });
        }
      }

      port.postMessage({ kind: 'done' });
    } catch (error) {
      finish({
        ok: false,
        error: error instanceof Error ? error.message : '发送长图数据到目标页面失败。',
      });
    }
  });
}

function formatPasteError(error: unknown): string {
  const raw = error instanceof Error ? error.message : '';
  if (/cannot access|extensions gallery|restricted|missing host permission/i.test(raw)) {
    return '当前页面受浏览器安全策略限制，无法粘贴长图切片，请在普通网页或 AI 对话页中使用。';
  }
  return raw || '粘贴长图切片到输入框失败，请重试。';
}

async function probeTabPasteFormat(
  tabId: number,
  preferredFormat: ImageExportFormat,
  sliceCount: number,
): Promise<ImageExportFormat> {
  if (preferredFormat !== 'webp') return preferredFormat;
  try {
    const res = (await browser.tabs.sendMessage(tabId, {
      type: 'DOMPARCEL_PROBE_PASTE_FORMAT',
      preferredFormat,
      sliceCount,
    })) as { ok?: boolean; format?: unknown } | undefined;
    if (res?.ok && isValidImageExportFormat(res.format)) {
      return res.format;
    }
  } catch {
    // 探测异常时保持默认格式
  }
  return preferredFormat;
}

export async function pasteCaptureSlicesToTab(
  tabId: number | undefined,
  tabUrl: string | undefined,
  captureId?: string,
): Promise<void> {
  if (typeof tabId !== 'number') return;

  if (isPasting) {
    await notifyTabToast(tabId, '正在准备粘贴长图切片，请稍候...', 'info', 2000);
    return;
  }

  try {
    assertCapturableUrl(tabUrl);
  } catch (error) {
    await notifyTabToast(tabId, formatPasteError(error), 'error', 4200);
    return;
  }

  isPasting = true;
  try {
    await ensurePasteTargetReady(tabId);

    const record = captureId ? await getCapture(captureId) : await getLatestCapture();
    if (!record) {
      void refreshContextMenus();
      const emptyMsg = captureId
        ? '该历史长图已过期或被清理，请重新选择或生成长图。'
        : '还没有可用的长图，请先右键「生成当前网页长图」。';
      await notifyTabToast(tabId, emptyMsg, 'error', 4200);
      return;
    }

    await notifyTabToast(tabId, '正在切分并准备高清切片...', 'info', LOADING_TOAST_MAX_MS);

    const [preferences, savedPlan] = await Promise.all([
      loadPreferences(),
      loadSlicePlan(record.id),
    ]);

    const resolvedPlan = resolvePastePlan(record, preferences, savedPlan);
    const effectiveFormat = await probeTabPasteFormat(
      tabId,
      resolvedPlan.imageFormat,
      resolvedPlan.enabledSlices.length,
    );

    const bundle = await buildPasteSlicesForCapture(
      record,
      preferences,
      savedPlan,
      effectiveFormat,
    );
    await ensurePasteTargetReady(tabId);
    const result = await streamFilesToTab(tabId, bundle.files);

    if (!result.ok) {
      await notifyTabToast(tabId, result.error, 'error', 4200);
      return;
    }

    await notifyTabToast(
      tabId,
      `已将 ${bundle.files.length} 张高清切片粘贴到输入框`,
      'success',
      3200,
    );
  } catch (error) {
    await notifyTabToast(tabId, formatPasteError(error), 'error', 4200);
  } finally {
    isPasting = false;
  }
}
