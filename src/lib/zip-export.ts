import { zipSync } from 'fflate';

export interface ZipFileEntry {
  filename: string;
  bytes: Uint8Array;
}

/**
 * 将 PNG/JPG 切片打包为单个 ZIP 文件。
 * 因图片本身已是压缩格式，采用无二次压缩存储模式（level: 0）以获得极速打包体验。
 */
export function buildSlicesZip(entries: readonly ZipFileEntry[]): Uint8Array<ArrayBuffer> {
  if (entries.length === 0) {
    throw new Error('至少需要一张切片才能打包 ZIP。');
  }

  const archiveMap: Record<string, Uint8Array> = {};
  for (const entry of entries) {
    archiveMap[entry.filename] = entry.bytes;
  }

  const zipped = zipSync(archiveMap, { level: 0 });
  return new Uint8Array(zipped);
}
