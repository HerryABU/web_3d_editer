import { unzipSync } from 'fflate';

export interface ZipFileEntry {
  path: string;
  data: Uint8Array;
}

export interface ZipArchive {
  files: ZipFileEntry[];
  byPath: Map<string, ZipFileEntry>;
}

/**
 * 浏览器与 Node 通用的 ZIP 读取器：仅依赖纯 JS 的 fflate，
 * 避免把 unzipper / pull-stream 等 Node CJS 模块打进离线桌面包。
 */
export function readZip(
  bytes: Uint8Array,
  maxEntries = 4000,
  maxFileBytes = 32 * 1024 * 1024,
): ZipArchive {
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new Error('不是有效的 .pptx 文件（缺少 ZIP 文件头）');
  }
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`PPTX ZIP 解析失败: ${reason}`);
  }
  const files: ZipFileEntry[] = [];
  const byPath = new Map<string, ZipFileEntry>();
  for (const [rawPath, data] of Object.entries(entries)) {
    if (rawPath.endsWith('/') || rawPath.length >= 512) continue;
    if (data.length > maxFileBytes) throw new Error(`PPTX 条目过大: ${rawPath}`);
    const path = rawPath.replace(/\\/g, '/');
    const entry: ZipFileEntry = { path, data };
    files.push(entry);
    byPath.set(path, entry);
    if (files.length >= maxEntries) break;
  }
  return { files, byPath };
}
