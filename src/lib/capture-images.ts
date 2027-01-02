import type { SnapdomPlugin } from '@zumer/snapdom';
import { bytesToBase64, isSafeHttpUrl, MAX_CAPTURE_PHYSICAL_WIDTH } from './html-capture-utils';

function repairSplitCandidate(source: HTMLImageElement, clone: HTMLImageElement) {
  // snapDOM 3.10 在 currentSrc 为空时按逗号拆分 srcset，可能把 URL 的一部分当成地址。
  // 仅当克隆地址是残片时才使用页面声明的备用 src，不自行拼接请求地址。
  if (source.currentSrc || !source.srcset || source.closest('picture')) return;
  const candidate = clone.getAttribute('src');
  if (!candidate || !source.getAttribute('src') || !isSafeHttpUrl(source.src)) return;
  // 描述符后的分隔逗号可以紧挨下一条 URL，例如 "a.jpg 1x,b.jpg 2x"。
  const tokens = source.srcset
    .replace(/(\s(?:\d+w|[\d.eE+-]+x)),+/g, '$1 ')
    .trim()
    .split(/\s+/)
    .map((token) => token.replace(/,+$/, ''));
  if (tokens.includes(candidate)) return;
  if (tokens.some((token) => token.includes(',') && token.split(',').includes(candidate))) {
    clone.src = source.src;
  }
}

async function readLoadedImage(image: HTMLImageElement): Promise<string> {
  const bitmap = await createImageBitmap(image);
  try {
    const ratio = Math.min(1, MAX_CAPTURE_PHYSICAL_WIDTH / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(bitmap.width * ratio)),
      Math.max(1, Math.round(bitmap.height * ratio)),
    );
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await canvas.convertToBlob();
      return `data:${blob.type};base64,${bytesToBase64(new Uint8Array(await blob.arrayBuffer()))}`;
    } finally {
      canvas.width = canvas.height = 0;
    }
  } finally {
    bitmap.close();
  }
}

export function createCaptureImageOptions() {
  const originals = new WeakMap<HTMLImageElement, HTMLImageElement>();
  const plugin: SnapdomPlugin = {
    name: 'domparcel-capture-images',
    afterClone({ clone, nodeMap }) {
      // nodeMap 是当前版本的内部映射，缺失时保留库的默认行为。
      if (!clone || !(nodeMap instanceof WeakMap || nodeMap instanceof Map)) return;
      for (const img of clone.querySelectorAll('img')) {
        const source: unknown = nodeMap.get(img);
        if (!(source instanceof HTMLImageElement)) continue;
        originals.set(img, source);
        repairSplitCandidate(source, img);
      }
    },
  };
  return {
    plugins: [plugin],
    async fallbackURL({ element, src }: { element?: HTMLImageElement; src?: string }) {
      const image = element && originals.get(element);
      if (!image?.complete || !image.naturalWidth || !src || image.currentSrc !== src) return '';
      try {
        return await readLoadedImage(image);
      } catch {
        // 浏览器禁止读取的跨域像素、解码或编码失败仍交给 snapDOM 显示占位和警告。
        return '';
      }
    },
  };
}
