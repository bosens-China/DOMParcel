import { describe, expect, it } from 'vitest';
import { getImageFormatMeta, IMAGE_FORMAT_OPTIONS, isValidImageExportFormat } from './image-format';

describe('image-format', () => {
  it('exposes WebP as the recommended default option alongside PNG and JPG', () => {
    expect(IMAGE_FORMAT_OPTIONS.map((item) => item.id)).toEqual(['webp', 'png', 'jpeg']);
    expect(getImageFormatMeta('webp')).toMatchObject({
      shortLabel: 'WebP',
      extension: 'webp',
      mimeType: 'image/webp',
      lossy: true,
    });
    expect(getImageFormatMeta('png')).toMatchObject({
      shortLabel: 'PNG',
      extension: 'png',
      mimeType: 'image/png',
      lossy: false,
    });
    expect(getImageFormatMeta('jpeg')).toMatchObject({
      shortLabel: 'JPG',
      extension: 'jpg',
      mimeType: 'image/jpeg',
      lossy: true,
    });
  });

  it('validates supported slice image formats strictly', () => {
    expect(isValidImageExportFormat('webp')).toBe(true);
    expect(isValidImageExportFormat('png')).toBe(true);
    expect(isValidImageExportFormat('jpeg')).toBe(true);
    expect(isValidImageExportFormat('gif')).toBe(false);
    expect(isValidImageExportFormat(null)).toBe(false);
  });
});
