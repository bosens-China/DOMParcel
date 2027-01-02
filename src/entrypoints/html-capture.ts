import { snapdom } from '@zumer/snapdom';
import { createCaptureImageOptions } from '@/lib/capture-images';
import { uploadTilesToBackground, type EncodedCaptureTile } from '@/lib/capture-upload-client';
import { installExtensionFetchProxy } from '@/lib/extension-fetch-proxy';
import { resolveCaptureScale } from '@/lib/html-capture-utils';
import {
  CAPTURE_TILE_MAX_PIXEL_HEIGHT,
  CAPTURE_TILE_WEBP_QUALITY,
  computeCaptureTileRects,
  resolveCaptureViewBoxHeight,
} from '@/lib/tile-layout';
import { suggestTrailingCropBottom } from '@/lib/tile-trim';

declare global {
  interface Window {
    __DOMPARCEL_HTML_CAPTURE_BOUND__?: boolean;
  }
}

type CaptureMessageResult = { ok: true; captureId: string } | { ok: false; error: string };

const TILE_ENCODE_CONCURRENCY = 4;

let isRunningInTab = false;

function resolvePageBackgroundColor(): string {
  const bodyBg = document.body ? getComputedStyle(document.body).backgroundColor : '';
  if (bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)' && bodyBg !== 'transparent') {
    return bodyBg;
  }
  const htmlBg = getComputedStyle(document.documentElement).backgroundColor;
  if (htmlBg && htmlBg !== 'rgba(0, 0, 0, 0)' && htmlBg !== 'transparent') {
    return htmlBg;
  }
  return '#ffffff';
}

function reportProgress(message: string): void {
  void browser.runtime.sendMessage({ type: 'REPORT_CAPTURE_PROGRESS', message }).catch(() => {
    // 弹窗关闭时忽略进度上报失败
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function encodeTileCanvas(
  canvas: HTMLCanvasElement,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; mimeType: string }> {
  try {
    let attemptedMime = 'image/webp';
    let blob = await canvasToBlob(canvas, attemptedMime, CAPTURE_TILE_WEBP_QUALITY);
    if (!blob || blob.size === 0) {
      attemptedMime = 'image/png';
      blob = await canvasToBlob(canvas, attemptedMime);
    }
    if (!blob || blob.size === 0) {
      throw new Error('长图分块处理失败，请重试。');
    }
    const buffer = await blob.arrayBuffer();
    return {
      bytes: new Uint8Array(buffer),
      mimeType: blob.type || attemptedMime,
    };
  } finally {
    // 编码完立即归零释放画布像素缓冲，防止超长网页累积占用显存与内存
    canvas.width = 0;
    canvas.height = 0;
  }
}

function summarizeCaptureWarnings(
  warnings: ReadonlyArray<{ code: string; message: string }>,
): string[] {
  const messages = new Set<string>();
  for (const item of warnings) {
    if (item.code === 'canvas-clamp' || item.code === 'raster-clamp') {
      messages.add('页面超过浏览器单画布高度上限，已自动等比微缩以保证长图完整生成。');
    } else if (item.code === 'iframe-cross-origin') {
      messages.add('页面包含受安全限制的跨域内嵌框架（iframe），相关区域可能无法完整显示。');
    } else if (item.code === 'image-fallback' || item.code === 'canvas-tainted') {
      messages.add('部分图像未能完整截取，长图中可能出现空白或占位图。');
    }
  }
  return [...messages];
}

async function runHtmlLongScreenshot(): Promise<string> {
  if (isRunningInTab) {
    throw new Error('当前页面正在生成长图，请稍候…');
  }

  isRunningInTab = true;
  const docEl = document.documentElement;
  const body = document.body;
  const viewportHeight = window.innerHeight || 800;
  const cssWidth = Math.max(docEl.clientWidth || window.innerWidth || 1280, 1);
  const cssHeight = Math.max(
    docEl.scrollHeight || 0,
    docEl.offsetHeight || 0,
    body?.scrollHeight || 0,
    body?.offsetHeight || 0,
    Math.ceil((window.scrollY || 0) + viewportHeight),
    1,
  );
  // currentCSSZoom 已累积所有祖先缩放，直接取 body（回退 html），避免重复相乘
  const rootZoom =
    (body as (HTMLElement & { currentCSSZoom?: number }) | null)?.currentCSSZoom ??
    (docEl as Element & { currentCSSZoom?: number }).currentCSSZoom ??
    1;
  const scale = resolveCaptureScale(cssWidth, window.devicePixelRatio || 1);
  const backgroundColor = resolvePageBackgroundColor();

  reportProgress('正在读取网页并加载图片…');
  const restoreFetch = installExtensionFetchProxy();

  try {
    const capture = await snapdom(docEl, {
      ...createCaptureImageOptions(),
      scale,
      dpr: 1,
      backgroundColor,
      embedFonts: 'auto',
      fast: true,
      compress: true,
      cache: 'soft',
    });

    const effectiveVbH = resolveCaptureViewBoxHeight(
      capture.meta.vbH,
      cssHeight,
      Math.abs(rootZoom - 1) > 0.01,
    );
    const tileRects = computeCaptureTileRects(
      capture.meta.vbW,
      effectiveVbH,
      scale,
      CAPTURE_TILE_MAX_PIXEL_HEIGHT,
    );

    const inFlight = new Set<Promise<unknown>>();
    const encodeTasks: Array<
      Promise<{ width: number; height: number; bytes: Uint8Array<ArrayBuffer>; mimeType: string }>
    > = [];
    let firstEncodeError: unknown = null;

    try {
      for (let i = 0; i < tileRects.length; i += 1) {
        if (firstEncodeError) break;
        if (inFlight.size >= TILE_ENCODE_CONCURRENCY) {
          await Promise.race(inFlight);
        }
        if (firstEncodeError) break;

        const rect = tileRects[i]!;
        reportProgress(
          tileRects.length > 1
            ? `正在分块生成高清长图（${i + 1}/${tileRects.length}）…`
            : '正在生成高清长图…',
        );

        const canvas = await capture.toCanvas({
          scale,
          dpr: 1,
          backgroundColor,
          crop: {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          },
        });

        const width = Math.max(1, canvas.width);
        const height = Math.max(1, canvas.height);

        const task = encodeTileCanvas(canvas).then((encoded) => ({
          width,
          height,
          bytes: encoded.bytes,
          mimeType: encoded.mimeType,
        }));

        const tracked = task
          .catch((err) => {
            firstEncodeError ??= err;
          })
          .finally(() => {
            inFlight.delete(tracked);
          });

        inFlight.add(tracked);
        encodeTasks.push(task);
      }
    } catch (loopError) {
      await Promise.allSettled(encodeTasks);
      throw loopError;
    }

    if (firstEncodeError) {
      await Promise.allSettled(encodeTasks);
      throw firstEncodeError instanceof Error
        ? firstEncodeError
        : new Error('长图分块处理失败，请重试。');
    }

    const rawTiles = await Promise.all(encodeTasks);
    const assembledTiles: EncodedCaptureTile[] = [];
    let currentYOffset = 0;

    for (let i = 0; i < rawTiles.length; i += 1) {
      const item = rawTiles[i]!;
      assembledTiles.push({
        index: i,
        yOffset: currentYOffset,
        width: item.width,
        height: item.height,
        mimeType: item.mimeType,
        bytes: item.bytes,
      });
      currentYOffset += item.height;
    }

    const suggestedCropBottom = await suggestTrailingCropBottom(
      assembledTiles,
      Math.round(viewportHeight * scale),
      scale,
    );
    const pixelWidth = assembledTiles[0]!.width;
    const warnings = summarizeCaptureWarnings(capture.warnings);

    reportProgress('正在保存到本地工作台…');
    return await uploadTilesToBackground({
      url: window.location.href,
      title: document.title.trim() || '未命名网页',
      cssWidth,
      cssHeight,
      scale,
      pixelWidth,
      pixelHeight: currentYOffset,
      tiles: assembledTiles,
      suggestedCropBottom,
      warnings,
    });
  } finally {
    restoreFetch();
    isRunningInTab = false;
  }
}

export default defineUnlistedScript(() => {
  if (window.__DOMPARCEL_HTML_CAPTURE_BOUND__) {
    return;
  }
  window.__DOMPARCEL_HTML_CAPTURE_BOUND__ = true;

  browser.runtime.onMessage.addListener(
    (
      message: unknown,
      _sender,
      sendResponse: (response: CaptureMessageResult) => void,
    ): true | undefined => {
      if (
        !message ||
        typeof message !== 'object' ||
        (message as { type?: unknown }).type !== 'RUN_HTML_CAPTURE'
      ) {
        return undefined;
      }

      void runHtmlLongScreenshot()
        .then((captureId) => sendResponse({ ok: true, captureId }))
        .catch((error) =>
          sendResponse({
            ok: false,
            error: error instanceof Error ? error.message : '生成长图失败，请重试。',
          }),
        );
      return true;
    },
  );
});
