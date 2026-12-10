import { zipSync } from 'fflate';

export interface ZipFileEntry {
  filename: string;
  bytes: Uint8Array;
}

/**
 * Packs PNG/JPEG slices into a single ZIP archive.
 * Uses store mode (level 0) because PNG/JPEG bytes are already compressed,
 * making archive creation near-instant even for dozens of high-res slices.
 */
export function buildSlicesZip(entries: readonly ZipFileEntry[]): Uint8Array {
  if (entries.length === 0) {
    throw new Error('至少需要一张切片才能打包 ZIP。');
  }

  const archiveMap: Record<string, Uint8Array> = {};
  for (const entry of entries) {
    archiveMap[entry.filename] = entry.bytes;
  }

  return zipSync(archiveMap, { level: 0 });
}
