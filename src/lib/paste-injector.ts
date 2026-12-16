import {
  computeVisibleCenter,
  findCompatibleFileInput,
  findTargetEditableElement,
} from './paste-targets';

export {
  computeVisibleCenter,
  findCompatibleFileInput,
  findTargetEditableElement,
  getDeepActiveElement,
  isFileInputCompatible,
  matchesAcceptToken,
  resolveEditableRoot,
} from './paste-targets';

export type PasteDeliveryMethod = 'drop' | 'file-input' | 'paste';

export type InjectFilesResult =
  { ok: true; method: PasteDeliveryMethod; count: number } | { ok: false; error: string };

const DROP_OVERLAY_WAIT_MS = 40;

function createFileDataTransfer(files: readonly File[]): DataTransfer {
  const dt = new DataTransfer();
  for (const file of files) {
    dt.items.add(file);
  }
  return dt;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function getTargetCenter(doc: Document, target: Element): { clientX: number; clientY: number } {
  const vw = doc.defaultView?.innerWidth ?? 1280;
  const vh = doc.defaultView?.innerHeight ?? 800;
  if (target === doc.body || target === doc.documentElement) {
    return { clientX: Math.round(vw / 2), clientY: Math.round(vh / 2) };
  }
  return computeVisibleCenter(target.getBoundingClientRect(), vw, vh);
}

function dispatchDrag(
  target: EventTarget,
  type: 'dragenter' | 'dragover' | 'drop' | 'dragleave',
  files: readonly File[],
  coords: { clientX: number; clientY: number },
): DragEvent {
  // 每次派发都创建新的 DataTransfer，避免跨异步微任务后浏览器清空其文件列表
  const dt = createFileDataTransfer(files);
  const event = new DragEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: coords.clientX,
    clientY: coords.clientY,
    dataTransfer: dt,
  });
  target.dispatchEvent(event);
  return event;
}

function isSameHierarchy(a: Element, b: Element): boolean {
  return a === b || a.contains(b) || b.contains(a);
}

async function tryDropInjection(
  doc: Document,
  anchor: HTMLElement | null,
  files: readonly File[],
): Promise<boolean> {
  const dropAnchor = anchor ?? doc.body;
  if (!dropAnchor) return false;

  const coords = getTargetCenter(doc, dropAnchor);
  dispatchDrag(dropAnchor, 'dragenter', files, coords);

  // 给 React / Angular 一帧时间挂载全屏或局部拖放浮层（如 ChatGPT / AI Studio）
  await delay(DROP_OVERLAY_WAIT_MS);

  const topAtPoint = doc.elementFromPoint(coords.clientX, coords.clientY);
  const liveTarget = topAtPoint && topAtPoint !== doc.documentElement ? topAtPoint : dropAnchor;

  const overlayIsSeparate = !isSameHierarchy(dropAnchor, liveTarget);
  if (overlayIsSeparate) {
    dispatchDrag(liveTarget, 'dragenter', files, coords);
  }

  const overEvent = dispatchDrag(liveTarget, 'dragover', files, coords);
  const effectiveTarget =
    !overEvent.defaultPrevented && liveTarget !== dropAnchor ? dropAnchor : liveTarget;

  let overHandled = overEvent.defaultPrevented;
  if (effectiveTarget === dropAnchor && liveTarget !== dropAnchor) {
    overHandled = dispatchDrag(dropAnchor, 'dragover', files, coords).defaultPrevented;
  }

  const dropEvent = dispatchDrag(effectiveTarget, 'drop', files, coords);
  // 仅当 dragover 与 drop 都被页面接管（或命中明确聚焦输入框）时才视为成功
  if (dropEvent.defaultPrevented && (anchor !== null || overHandled)) {
    return true;
  }

  // 严格与 dragenter 一一配对发送 dragleave，避免把页面拖放计数器减到负数
  if (overlayIsSeparate) {
    dispatchDrag(liveTarget, 'dragleave', files, coords);
  }
  dispatchDrag(dropAnchor, 'dragleave', files, coords);
  return false;
}

function tryFileInputInjection(
  doc: Document,
  anchor: HTMLElement | null,
  files: readonly File[],
  scope: 'local' | 'global',
): boolean {
  const input = findCompatibleFileInput(doc, anchor, files, scope);
  if (!input) return false;

  const dt = createFileDataTransfer(files);
  input.files = dt.files;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  return true;
}

function tryPasteInjection(target: HTMLElement | null, files: readonly File[]): boolean {
  if (!target) return false;

  target.focus();
  const dt = createFileDataTransfer(files);
  const event = new ClipboardEvent('paste', {
    bubbles: true,
    cancelable: true,
    composed: true,
    clipboardData: dt,
  });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

/**
 * 将多张切片图片或 PDF 文件一次性粘贴到当前页面：
 * 1. 先对主输入框尝试多文件拖放；
 * 2. 未接管时依次尝试同输入区 <input type="file"> 与聚焦框模拟粘贴；
 * 3. 最后才回退到全页非导航/非无关弹窗的兼容 <input type="file">。
 */
export async function injectFilesIntoPage(
  doc: Document,
  files: readonly File[],
): Promise<InjectFilesResult> {
  if (files.length === 0) {
    return { ok: false, error: '没有可粘贴的文件。' };
  }

  const editableTarget = findTargetEditableElement(doc);
  if (editableTarget) {
    editableTarget.focus();
  }

  if (await tryDropInjection(doc, editableTarget, files)) {
    return { ok: true, method: 'drop', count: files.length };
  }

  if (tryFileInputInjection(doc, editableTarget, files, 'local')) {
    return { ok: true, method: 'file-input', count: files.length };
  }

  if (tryPasteInjection(editableTarget, files)) {
    return { ok: true, method: 'paste', count: files.length };
  }

  if (tryFileInputInjection(doc, editableTarget, files, 'global')) {
    return { ok: true, method: 'file-input', count: files.length };
  }

  const isPdfOnly = files.every((file) => file.type === 'application/pdf');
  return {
    ok: false,
    error: isPdfOnly
      ? '未检测到可上传 PDF 的输入框，请先点击 AI 对话输入框后再试。'
      : '未检测到可上传图片的输入框，请先点击 AI 对话输入框后再试。',
  };
}
