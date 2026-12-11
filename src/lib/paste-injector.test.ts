import { describe, expect, it } from 'vitest';
import { computeVisibleCenter, isFileInputCompatible, matchesAcceptToken } from './paste-injector';

describe('paste-injector file input matching', () => {
  const webpFile = { name: 'page-01.webp', type: 'image/webp' };
  const pngFile = { name: 'page-01.png', type: 'image/png' };
  const jpgFile = { name: 'page-02.jpg', type: 'image/jpeg' };
  const pdfFile = { name: 'page.pdf', type: 'application/pdf' };

  it('matches MIME wildcards, exact MIMEs, and file extensions including WebP', () => {
    expect(matchesAcceptToken('*/*', webpFile)).toBe(true);
    expect(matchesAcceptToken('image/*', webpFile)).toBe(true);
    expect(matchesAcceptToken('.webp', webpFile)).toBe(true);
    expect(matchesAcceptToken('image/png', webpFile)).toBe(false);
    expect(matchesAcceptToken('*/*', pngFile)).toBe(true);
    expect(matchesAcceptToken('image/*', pngFile)).toBe(true);
    expect(matchesAcceptToken('image/*', pdfFile)).toBe(false);
    expect(matchesAcceptToken('application/pdf', pdfFile)).toBe(true);
    expect(matchesAcceptToken('.jpeg', jpgFile)).toBe(true);
    expect(matchesAcceptToken('.png', pngFile)).toBe(true);
    expect(matchesAcceptToken('.pdf', pngFile)).toBe(false);
  });

  it('requires multiple attribute when injecting more than one file', () => {
    expect(
      isFileInputCompatible({ disabled: false, multiple: false, accept: 'image/*' }, [
        pngFile,
        jpgFile,
      ]),
    ).toBe(false);
    expect(
      isFileInputCompatible({ disabled: false, multiple: true, accept: 'image/*' }, [
        pngFile,
        jpgFile,
      ]),
    ).toBe(true);
    expect(
      isFileInputCompatible({ disabled: false, multiple: false, accept: '.pdf' }, [pdfFile]),
    ).toBe(true);
  });

  it('rejects disabled inputs and incompatible accept lists', () => {
    expect(isFileInputCompatible({ disabled: true, multiple: true, accept: '' }, [pngFile])).toBe(
      false,
    );
    expect(
      isFileInputCompatible({ disabled: false, multiple: true, accept: 'audio/*,.mp3' }, [pngFile]),
    ).toBe(false);
    expect(
      isFileInputCompatible(
        { disabled: false, multiple: true, accept: 'image/png, image/jpeg, .pdf' },
        [pngFile, jpgFile, pdfFile],
      ),
    ).toBe(true);
  });

  it('computes center within the visible viewport overlap instead of clamping to 1px edge', () => {
    // 超过视口高度的长容器，应落在可见视口中央而非 y=1 或 y=vh-1
    expect(
      computeVisibleCenter(
        { left: 0, right: 1280, top: -2000, bottom: 5000, width: 1280, height: 7000 },
        1280,
        800,
      ),
    ).toEqual({ clientX: 640, clientY: 400 });

    // 部分在底部露出的输入框，取露出区域的中心
    expect(
      computeVisibleCenter(
        { left: 200, right: 1000, top: 680, bottom: 860, width: 800, height: 180 },
        1280,
        800,
      ),
    ).toEqual({ clientX: 600, clientY: 740 });

    // 完全在视口外的元素，安全回退到视口正中
    expect(
      computeVisibleCenter(
        { left: 0, right: 400, top: 1200, bottom: 1300, width: 400, height: 100 },
        1280,
        800,
      ),
    ).toEqual({ clientX: 640, clientY: 400 });
  });
});
