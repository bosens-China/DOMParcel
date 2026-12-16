import { IMAGE_FORMAT_OPTIONS } from './image-format';
import type { ImageExportFormat } from './types';

const TEXT_LIKE_INPUT_TYPES = new Set(['text', 'search', 'url', 'email', '']);
const CONTENT_EDITABLE_SELECTOR = '[contenteditable]:not([contenteditable="false"])';

export function getDeepActiveElement(doc: Document): Element | null {
  let current: Element | null = doc.activeElement;
  while (current && current.shadowRoot?.activeElement) {
    current = current.shadowRoot.activeElement;
  }
  return current;
}

function isElementVisible(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.closest('[aria-hidden="true"], [inert]')) return false;
  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  if (
    style &&
    (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')
  ) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function resolveEditableRoot(el: Element | null): HTMLElement | null {
  if (!el || !(el instanceof HTMLElement)) return null;

  if (el instanceof HTMLTextAreaElement) {
    return !el.disabled && !el.readOnly ? el : null;
  }
  if (el instanceof HTMLInputElement) {
    return !el.disabled && !el.readOnly && TEXT_LIKE_INPUT_TYPES.has(el.type.toLowerCase())
      ? el
      : null;
  }
  if (el.isContentEditable || el.getAttribute('role') === 'textbox') {
    const editableHost = el.closest(`${CONTENT_EDITABLE_SELECTOR}, [role="textbox"]`);
    if (
      editableHost instanceof HTMLElement &&
      editableHost.getAttribute('aria-disabled') !== 'true'
    ) {
      return editableHost;
    }
    return el.getAttribute('aria-disabled') !== 'true' ? el : null;
  }

  return null;
}

function scoreEditableCandidate(el: HTMLElement, viewportHeight: number): number {
  const rect = el.getBoundingClientRect();
  let score = Math.min(rect.width * rect.height, 120_000) / 1000;

  if (el.id === 'prompt-textarea') score += 500;
  if (el instanceof HTMLTextAreaElement) score += 80;
  if (el.isContentEditable) score += 70;
  if (el.getAttribute('role') === 'textbox') score += 40;
  if (el.closest('form')) score += 30;
  if (el.closest('main')) score += 20;

  // 常见 AI 对话主输入框位于页面中下部，给予更高权重避免误选顶部系统指令框或搜索框
  if (viewportHeight > 0 && rect.top >= viewportHeight * 0.45) {
    score += 120;
  }

  const hint =
    `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('placeholder') ?? ''}`.toLowerCase();
  if (/search|搜索|system instruction|系统指令/.test(hint)) {
    score -= 240;
  }

  return score;
}

export function findTargetEditableElement(doc: Document): HTMLElement | null {
  const active = resolveEditableRoot(getDeepActiveElement(doc));
  if (active && isElementVisible(active)) {
    return active;
  }

  const selector = [
    '#prompt-textarea',
    'textarea:not([disabled]):not([readonly])',
    `${CONTENT_EDITABLE_SELECTOR}:not([aria-disabled="true"])`,
    '[role="textbox"]:not([aria-disabled="true"])',
  ].join(', ');

  const seen = new Set<HTMLElement>();
  const candidates: HTMLElement[] = [];

  for (const node of doc.querySelectorAll(selector)) {
    const root = resolveEditableRoot(node);
    if (!root || seen.has(root) || !isElementVisible(root)) continue;
    seen.add(root);
    candidates.push(root);
  }

  if (candidates.length === 0) return null;

  const viewportHeight = doc.defaultView?.innerHeight ?? 0;
  candidates.sort(
    (a, b) => scoreEditableCandidate(b, viewportHeight) - scoreEditableCandidate(a, viewportHeight),
  );
  return candidates[0] ?? null;
}

function normalizeExtension(ext: string): string {
  const lower = ext.toLowerCase();
  return lower === '.jpeg' ? '.jpg' : lower;
}

function fileExtension(filename: string): string {
  const dotIndex = filename.lastIndexOf('.');
  if (dotIndex < 0) return '';
  return normalizeExtension(filename.slice(dotIndex));
}

export function matchesAcceptToken(token: string, file: Pick<File, 'name' | 'type'>): boolean {
  const normalized = token.trim().toLowerCase();
  if (!normalized || normalized === '*/*') return true;

  const mime = file.type.toLowerCase();
  if (normalized.endsWith('/*')) {
    const prefix = normalized.slice(0, -1);
    return mime.startsWith(prefix);
  }

  if (normalized.startsWith('.')) {
    return fileExtension(file.name) === normalizeExtension(normalized);
  }

  return mime === normalized;
}

export function isFileInputCompatible(
  input: Pick<HTMLInputElement, 'disabled' | 'multiple' | 'accept'>,
  files: ReadonlyArray<Pick<File, 'name' | 'type'>>,
): boolean {
  if (input.disabled || files.length === 0) return false;
  if (files.length > 1 && !input.multiple) return false;

  const rawAccept = (input.accept ?? '').trim();
  if (!rawAccept) return true;

  const tokens = rawAccept
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  if (tokens.length === 0) return true;

  return files.every((file) => tokens.some((token) => matchesAcceptToken(token, file)));
}

function isUnrelatedFileInput(input: HTMLInputElement, anchor: HTMLElement | null): boolean {
  if (input.closest('nav, header, footer')) return true;
  const dialog = input.closest('[role="dialog"], dialog');
  if (dialog && (!anchor || !dialog.contains(anchor))) {
    return true;
  }
  return false;
}

function scoreFileInput(
  input: HTMLInputElement,
  files: ReadonlyArray<Pick<File, 'name' | 'type'>>,
): number {
  let score = 0;
  if (input.multiple) score += 50;
  if (!input.accept) score += 20;
  if (files.every((f) => f.type.startsWith('image/')) && /image\//i.test(input.accept)) {
    score += 15;
  }
  if (
    files.every((f) => f.type === 'application/pdf') &&
    /(?:application\/pdf|\.pdf)/i.test(input.accept)
  ) {
    score += 15;
  }
  return score;
}

function* fileInputGroups(doc: Document, anchor: HTMLElement | null, includeGlobal: boolean) {
  if (anchor) {
    const form = anchor.closest('form');
    if (form) {
      yield form.querySelectorAll<HTMLInputElement>('input[type="file"]');
    }

    let container: HTMLElement | null = anchor.parentElement;
    for (let depth = 0; depth < 5 && container && container !== doc.body; depth += 1) {
      yield container.querySelectorAll<HTMLInputElement>('input[type="file"]');
      container = container.parentElement;
    }

    const rootNode = anchor.getRootNode();
    if (rootNode instanceof ShadowRoot) {
      yield rootNode.querySelectorAll<HTMLInputElement>('input[type="file"]');
    }
  }

  if (includeGlobal) {
    yield doc.querySelectorAll<HTMLInputElement>('input[type="file"]');
  }
}

export function findCompatibleFileInput(
  doc: Document,
  anchor: HTMLElement | null,
  files: ReadonlyArray<Pick<File, 'name' | 'type'>>,
  scope: 'local' | 'global' = 'local',
): HTMLInputElement | null {
  for (const group of fileInputGroups(doc, anchor, scope === 'global')) {
    const compatible = [...group].filter(
      (input) => !isUnrelatedFileInput(input, anchor) && isFileInputCompatible(input, files),
    );
    compatible.sort((a, b) => scoreFileInput(b, files) - scoreFileInput(a, files));
    if (compatible[0]) return compatible[0];
  }
  return null;
}

export function computeVisibleCenter(
  rect: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom' | 'width' | 'height'>,
  viewportWidth: number,
  viewportHeight: number,
): { clientX: number; clientY: number } {
  const vw = Math.max(2, viewportWidth);
  const vh = Math.max(2, viewportHeight);
  const left = Math.max(0, rect.left);
  const right = Math.min(vw, rect.right);
  const top = Math.max(0, rect.top);
  const bottom = Math.min(vh, rect.bottom);

  if (right > left && bottom > top) {
    return {
      clientX: Math.max(1, Math.min(vw - 1, Math.round((left + right) / 2))),
      clientY: Math.max(1, Math.min(vh - 1, Math.round((top + bottom) / 2))),
    };
  }

  return { clientX: Math.round(vw / 2), clientY: Math.round(vh / 2) };
}

/**
 * 探测目标页面的文件上传框是否接受 WebP：
 * 若页面存在显式限制仅允许 PNG/JPG 的上传框，则自动回退到兼容格式。
 */
export function resolveCompatiblePasteFormat(
  doc: Document,
  preferredFormat: ImageExportFormat,
  sliceCount = 1,
): ImageExportFormat {
  if (preferredFormat !== 'webp') {
    return preferredFormat;
  }

  const count = Math.max(1, Math.floor(sliceCount));
  const anchor = findTargetEditableElement(doc);
  const buildCandidates = (sampleCount: number) =>
    IMAGE_FORMAT_OPTIONS.map(({ id, extension, mimeType }) => ({
      id,
      files: Array.from({ length: sampleCount }, (_, idx) => ({
        name: `slice-${idx + 1}.${extension}`,
        type: mimeType,
      })),
    }));

  const multiCandidates = buildCandidates(count);
  const singleCandidates = count > 1 ? buildCandidates(1) : null;

  for (const group of fileInputGroups(doc, anchor, true)) {
    const inputs = [...group].filter((input) => !isUnrelatedFileInput(input, anchor));
    for (const { id, files } of multiCandidates) {
      if (inputs.some((input) => isFileInputCompatible(input, files))) return id;
    }
    // 某些站点多图走拖放/粘贴，但页面内单文件上传框仍能反映后端 accept 限制（如仅允许 PNG/JPG）
    if (singleCandidates) {
      for (const { id, files } of singleCandidates) {
        if (inputs.some((input) => isFileInputCompatible(input, files))) return id;
      }
    }
  }

  return preferredFormat;
}
