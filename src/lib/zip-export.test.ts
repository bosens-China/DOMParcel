import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildSlicesZip } from './zip-export';

describe('zip-export', () => {
  it('packs multiple slices into a single valid ZIP archive with exact bytes', () => {
    const first = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const second = new Uint8Array([255, 216, 255, 224, 9, 8, 7]);

    const zipBytes = buildSlicesZip([
      { filename: 'item-01.png', bytes: first },
      { filename: 'item-02.jpg', bytes: second },
    ]);

    const unpacked = unzipSync(zipBytes);
    expect(Object.keys(unpacked).sort()).toEqual(['item-01.png', 'item-02.jpg']);
    expect(unpacked['item-01.png']).toEqual(first);
    expect(unpacked['item-02.jpg']).toEqual(second);
  });

  it('throws when trying to pack an empty slice list', () => {
    expect(() => buildSlicesZip([])).toThrow();
  });
});
