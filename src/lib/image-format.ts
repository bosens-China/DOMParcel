import type { ImageExportFormat } from './types';

export const LOSSY_IMAGE_QUALITY = 0.92;

export interface ImageFormatOption {
  id: ImageExportFormat;
  shortLabel: 'WebP' | 'PNG' | 'JPG';
  optionLabel: string;
  extension: 'webp' | 'png' | 'jpg';
  mimeType: 'image/webp' | 'image/png' | 'image/jpeg';
  lossy: boolean;
  hint: string;
}

export const IMAGE_FORMAT_OPTIONS: readonly ImageFormatOption[] = [
  {
    id: 'webp',
    shortLabel: 'WebP',
    optionLabel: 'WebP 高清（推荐）',
    extension: 'webp',
    mimeType: 'image/webp',
    lossy: true,
    hint: '体积约为 PNG 的 1/8 且文字锐利，适合粘贴到 AI 与分享（复制剪贴板固定为 PNG）。',
  },
  {
    id: 'png',
    shortLabel: 'PNG',
    optionLabel: 'PNG 无损',
    extension: 'png',
    mimeType: 'image/png',
    lossy: false,
    hint: '像素级无损压缩，文件体积较大，适合原画存档与设计软件。',
  },
  {
    id: 'jpeg',
    shortLabel: 'JPG',
    optionLabel: 'JPG 兼容',
    extension: 'jpg',
    mimeType: 'image/jpeg',
    lossy: true,
    hint: '兼容仅支持 JPG/PNG 格式的网页。',
  },
] as const;

export function isValidImageExportFormat(value: unknown): value is ImageExportFormat {
  return value === 'webp' || value === 'png' || value === 'jpeg';
}

export function getImageFormatMeta(format: ImageExportFormat): ImageFormatOption {
  return IMAGE_FORMAT_OPTIONS.find((item) => item.id === format) ?? IMAGE_FORMAT_OPTIONS[0]!;
}
