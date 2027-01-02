import { buildPasteMergedBatchPdf } from '@/lib/batch-pdf-paste';
import { formatShortCaptureTitle } from '@/lib/capture-ordering';
import { refreshContextMenus } from '@/lib/context-menus';
import { assertCapturableUrl, bytesToBase64 } from '@/lib/html-capture-utils';
import { isValidImageExportFormat } from '@/lib/image-format';
import type { InjectFilesResult } from '@/lib/paste-injector';
import {
  buildPastePdfForCapture,
  buildPasteSlicesForCapture,
  resolvePastePlan,
  type PasteFilePayload,
  type PastePayloadMode,
} from '@/lib/paste-payload';
import {
  getBatchCaptureSummaries,
  getCapture,
  getLatestCapture,
  loadPreferences,
  loadSlicePlan,
} from '@/lib/storage';
import type { ImageExportFormat } from '@/lib/types';

const PASTE_PACKET_BYTES = 1_500_000;
const PASTE_STREAM_TIMEOUT_MS = 25_000;
const LOADING_TOAST_MAX_MS = 30_000;

type ActivePasteMode = PastePayloadMode | 'batch-pdf';

let activePasteMode: ActivePasteMode | null = null;

// 页面接管事件或设置文件输入框后，扩展无法确认网站是否接受文件或完成上传。
function pasteAttempt(subject: string) {
  return { text: `已尝试粘贴${subject}，请在网页上确认结果。`, tone: 'info' } as const;
}

export function formatSingleSlicesPasteToast(title: string, sliceCount: number) {
  const shortTitle = formatShortCaptureTitle(title, 16);
  return pasteAttempt(`「${shortTitle}」的 ${sliceCount} 张切片`);
}

export function formatSinglePdfPasteToast(title: string, pageCount: number) {
  const shortTitle = formatShortCaptureTitle(title, 16);
  return pasteAttempt(`「${shortTitle}」的 PDF（${pageCount} 页）`);
}

export function formatBatchMergedPdfPasteToast(captureCount: number, pageCount: number) {
  return pasteAttempt(`合并 PDF（${captureCount} 个网页，共 ${pageCount} 页）`);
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
              : '粘贴文件到输入框失败，请重试。',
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
        error: error instanceof Error ? error.message : '发送文件数据到目标页面失败。',
      });
    }
  });
}

function formatPasteError(error: unknown, mode: ActivePasteMode): string {
  const raw = error instanceof Error ? error.message : '';
  const isPdf = mode === 'pdf' || mode === 'batch-pdf';
  if (/cannot access|extensions gallery|restricted|missing host permission/i.test(raw)) {
    return isPdf
      ? '当前页面受浏览器安全策略限制，无法粘贴长图 PDF，请在普通网页或 AI 对话页中使用。'
      : '当前页面受浏览器安全策略限制，无法粘贴长图切片，请在普通网页或 AI 对话页中使用。';
  }
  if (raw) return raw;
  return isPdf ? '粘贴长图 PDF 到输入框失败，请重试。' : '粘贴长图切片到输入框失败，请重试。';
}

function getBusyPasteMessage(mode: ActivePasteMode): string {
  if (mode === 'batch-pdf') {
    return '已有批次合并 PDF 粘贴任务正在进行，请稍候…';
  }
  return mode === 'pdf'
    ? '已有长图 PDF 粘贴任务正在进行，请稍候…'
    : '已有长图切片粘贴任务正在进行，请稍候…';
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

export async function pasteCaptureToTab(
  tabId: number | undefined,
  tabUrl: string | undefined,
  mode: PastePayloadMode = 'slices',
  captureId?: string,
): Promise<void> {
  if (typeof tabId !== 'number') return;

  if (activePasteMode !== null) {
    await notifyTabToast(tabId, getBusyPasteMessage(activePasteMode), 'info', 2000);
    return;
  }

  try {
    assertCapturableUrl(tabUrl);
  } catch (error) {
    await notifyTabToast(tabId, formatPasteError(error, mode), 'error', 4200);
    return;
  }

  activePasteMode = mode;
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

    const preparingText = mode === 'pdf' ? '正在生成高清多页 PDF…' : '正在切分并准备高清切片…';
    await notifyTabToast(tabId, preparingText, 'info', LOADING_TOAST_MAX_MS);

    const [preferences, savedPlan] = await Promise.all([
      loadPreferences(),
      loadSlicePlan(record.id),
    ]);

    const bundle =
      mode === 'pdf'
        ? await buildPastePdfForCapture(record, preferences, savedPlan)
        : await (async () => {
            const resolvedPlan = resolvePastePlan(record, preferences, savedPlan);
            const effectiveFormat = await probeTabPasteFormat(
              tabId,
              resolvedPlan.imageFormat,
              resolvedPlan.enabledSlices.length,
            );
            return buildPasteSlicesForCapture(record, preferences, savedPlan, effectiveFormat);
          })();

    await ensurePasteTargetReady(tabId);
    const result = await streamFilesToTab(tabId, bundle.files);

    if (!result.ok) {
      await notifyTabToast(tabId, result.error, 'error', 4200);
      return;
    }

    const toast =
      mode === 'pdf'
        ? formatSinglePdfPasteToast(bundle.captureTitle, bundle.sliceCount)
        : formatSingleSlicesPasteToast(bundle.captureTitle, bundle.files.length);
    await notifyTabToast(tabId, toast.text, toast.tone);
  } catch (error) {
    await notifyTabToast(tabId, formatPasteError(error, mode), 'error', 4200);
  } finally {
    activePasteMode = null;
  }
}

export async function pasteBatchMergedPdfToTab(
  tabId: number | undefined,
  tabUrl: string | undefined,
  batchId: string,
): Promise<void> {
  if (typeof tabId !== 'number') return;

  if (activePasteMode !== null) {
    await notifyTabToast(tabId, getBusyPasteMessage(activePasteMode), 'info', 2000);
    return;
  }

  try {
    assertCapturableUrl(tabUrl);
  } catch (error) {
    await notifyTabToast(tabId, formatPasteError(error, 'batch-pdf'), 'error', 4200);
    return;
  }

  activePasteMode = 'batch-pdf';
  try {
    await ensurePasteTargetReady(tabId);

    const summaries = await getBatchCaptureSummaries(batchId);
    if (summaries.length === 0) {
      void refreshContextMenus();
      await notifyTabToast(
        tabId,
        '该批次长图已过期或被清理，请重新选择或生成长图。',
        'error',
        4200,
      );
      return;
    }

    if (summaries.length < 2) {
      void refreshContextMenus();
    }

    await notifyTabToast(
      tabId,
      `正在合并生成 ${summaries.length} 个网页的高清 PDF…`,
      'info',
      LOADING_TOAST_MAX_MS,
    );

    const preferences = await loadPreferences();
    const merged = await buildPasteMergedBatchPdf(
      summaries.map((item) => item.id),
      preferences,
    );

    await ensurePasteTargetReady(tabId);
    const result = await streamFilesToTab(tabId, [merged.file]);

    if (!result.ok) {
      await notifyTabToast(tabId, result.error, 'error', 4200);
      return;
    }

    const toast = formatBatchMergedPdfPasteToast(merged.captureCount, merged.pageCount);
    await notifyTabToast(tabId, toast.text, toast.tone);
  } catch (error) {
    await notifyTabToast(tabId, formatPasteError(error, 'batch-pdf'), 'error', 4200);
  } finally {
    activePasteMode = null;
  }
}
