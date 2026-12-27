// Node.js 只读文件夹扫描导入内核：支持 .git、node_modules 与其他 . 开头目录/文件（默认全部包含，可开关）。
// 关键能力：
//  - 目录剪枝：关闭某个开关时不进入对应子树，避免遍历海量无关对象；
//  - 二进制识别：不仅看扩展名，还对未知扩展名/无扩展名文件探测前 8KB 的 NUL 与控制字符比例，
//    使 .git/config、HEAD、hooks/*.sample、无扩展名文本可正常导入，而 .git/objects 压缩包、.pack、图片字体等自动跳过；
//  - 预算护栏：单文件大小、总字节数、最大文件数超限均精确计数上报，不静默丢失也不撑爆 IPC/渲染进程内存；
//  - 路径保持：返回相对于所选根目录的正斜杠路径（与 HTML 内部引用、webkitRelativePath 去顶层行为一致）。
import fs from 'node:fs';
import path from 'node:path';

export interface DirectoryImportOptions {
  includeGit?: boolean;
  includeNodeModules?: boolean;
  includeDotFiles?: boolean;
  maxFileBytes?: number;
  maxTotalBytes?: number;
  maxFiles?: number;
  followSymlinks?: boolean;
}

export type DirectoryFileCategory = 'html' | 'style' | 'script' | 'git' | 'node_modules' | 'dot' | 'asset';

export interface DirectoryImportStats {
  scannedDirs: number;
  scannedFiles: number;
  importedFiles: number;
  totalBytes: number;
  gitFiles: number;
  nodeModulesFiles: number;
  dotFiles: number;
  prunedByFilter: number;
  skippedBinary: number;
  skippedTooLarge: number;
  skippedBudget: number;
  maxFileBytesLimit: number;
  maxTotalBytesLimit: number;
  maxFilesLimit: number;
  truncated: boolean;
  durationMs: number;
}

export interface DirectoryImportResult {
  rootDir: string;
  rootName: string;
  files: Array<{ path: string; content: string }>;
  categories: Record<string, DirectoryFileCategory>;
  stats: DirectoryImportStats;
}

export const KNOWN_BINARY_EXTENSIONS: ReadonlySet<string> = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.tif', '.tiff', '.avif',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.pdf', '.zip', '.gz', '.tgz', '.bz2', '.xz', '.7z', '.rar', '.tar', '.br',
  '.wasm', '.dll', '.so', '.dylib', '.exe', '.msi', '.pyc', '.pyd', '.pyo', '.o', '.obj', '.a', '.lib',
  '.pak', '.dat', '.bin', '.enc', '.sqlite', '.sqlite3', '.db', '.icns', '.psd',
  '.mp3', '.ogg', '.wav', '.flac', '.mp4', '.webm', '.avi', '.mov', '.mkv',
  '.pack', '.idx', '.rev', '.bitmap', '.swf', '.ttc',
]);

const DEFAULT_MAX_FILE_BYTES = 64 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 192 * 1024 * 1024;

export function normalizeDirectoryImportOptions(raw?: DirectoryImportOptions): Required<DirectoryImportOptions> {
  const o = raw && typeof raw === 'object' ? raw : {};
  const clampInt = (v: unknown, def: number, min: number, max: number) => {
    return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.floor(v))) : def;
  };
  return {
    includeGit: typeof o.includeGit === 'boolean' ? o.includeGit : true,
    includeNodeModules: typeof o.includeNodeModules === 'boolean' ? o.includeNodeModules : true,
    includeDotFiles: typeof o.includeDotFiles === 'boolean' ? o.includeDotFiles : true,
    maxFileBytes: clampInt(o.maxFileBytes, DEFAULT_MAX_FILE_BYTES, 64 * 1024, 128 * 1024 * 1024),
    maxTotalBytes: clampInt(o.maxTotalBytes, DEFAULT_MAX_TOTAL_BYTES, 4 * 1024 * 1024, 1024 * 1024 * 1024),
    maxFiles: clampInt(o.maxFiles, 15_000, 1, 50_000),
    followSymlinks: o.followSymlinks === true,
  };
}

/** 读取文件前 maxBytes 字节，判断是否像文本（无 NUL 且控制字符比例极低）。 */
export function looksLikeTextFile(filePath: string, size: number): boolean {
  if (size === 0) return true;
  const probeSize = Math.min(size, 8192);
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(probeSize);
    const n = fs.readSync(fd, buf, 0, probeSize, 0);
    let suspicious = 0;
    for (let i = 0; i < n; i += 1) {
      const b = buf[i];
      if (b === 0) return false;
      if ((b < 0x09 || (b > 0x0d && b < 0x20)) && b !== 0x1b) suspicious += 1;
    }
    return n === 0 || suspicious / n <= 0.05;
  } finally {
    fs.closeSync(fd);
  }
}

interface DirFrame {
  abs: string;
  rel: string;
  inGit: boolean;
  inNodeModules: boolean;
  inDot: boolean;
}

/** 只读扫描指定文件夹并返回全部文本文件内容、分类与统计信息。 */
export function readSourceDirectory(inputDir: string, rawOptions?: DirectoryImportOptions): DirectoryImportResult {
  const started = performance.now();
  if (typeof inputDir !== 'string' || !inputDir.trim()) throw new TypeError('文件夹路径必须是非空字符串');
  const rootDir = path.resolve(inputDir);
  const stat = fs.statSync(rootDir);
  if (!stat.isDirectory()) throw new Error(`目标路径不是文件夹：${rootDir}`);
  const opts = normalizeDirectoryImportOptions(rawOptions);

  const files: Array<{ path: string; content: string }> = [];
  const categories: Record<string, DirectoryFileCategory> = {};
  const stats: DirectoryImportStats = {
    scannedDirs: 0,
    scannedFiles: 0,
    importedFiles: 0,
    totalBytes: 0,
    gitFiles: 0,
    nodeModulesFiles: 0,
    dotFiles: 0,
    prunedByFilter: 0,
    skippedBinary: 0,
    skippedTooLarge: 0,
    skippedBudget: 0,
    maxFileBytesLimit: opts.maxFileBytes,
    maxTotalBytesLimit: opts.maxTotalBytes,
    maxFilesLimit: opts.maxFiles,
    truncated: false,
    durationMs: 0,
  };

  const stack: DirFrame[] = [{ abs: rootDir, rel: '', inGit: false, inNodeModules: false, inDot: false }];
  while (stack.length > 0) {
    const frame = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(frame.abs, { withFileTypes: true });
    } catch {
      continue; // 权限不足或不可读子目录容错跳过
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    for (const entry of entries) {
      const abs = path.join(frame.abs, entry.name);
      const rel = frame.rel ? `${frame.rel}/${entry.name}` : entry.name;
      let isDir = entry.isDirectory();
      let isFile = entry.isFile();
      if (entry.isSymbolicLink()) {
        if (!opts.followSymlinks) continue;
        try {
          const st = fs.statSync(abs);
          isDir = st.isDirectory();
          isFile = st.isFile();
        } catch { continue; }
      }

      const lowerName = entry.name.toLowerCase();
      const nextInGit = frame.inGit || lowerName === '.git';
      const nextInNodeModules = frame.inNodeModules || lowerName === 'node_modules';
      const nextInDot = frame.inDot || (entry.name.startsWith('.') && lowerName !== '.git');

      if (nextInGit && !opts.includeGit) { stats.prunedByFilter += 1; continue; }
      if (nextInNodeModules && !opts.includeNodeModules) { stats.prunedByFilter += 1; continue; }
      if (nextInDot && !opts.includeDotFiles) { stats.prunedByFilter += 1; continue; }

      if (isDir) {
        stats.scannedDirs += 1;
        stack.push({ abs, rel, inGit: nextInGit, inNodeModules: nextInNodeModules, inDot: nextInDot });
        continue;
      }
      if (!isFile) continue;
      stats.scannedFiles += 1;

      let size: number;
      try { size = fs.statSync(abs).size; } catch { continue; }
      if (size > opts.maxFileBytes) { stats.skippedTooLarge += 1; continue; }

      const ext = path.extname(entry.name).toLowerCase();
      const binaryByExt = KNOWN_BINARY_EXTENSIONS.has(ext);
      if (binaryByExt || (!looksLikeTextFile(abs, size))) {
        stats.skippedBinary += 1;
        continue;
      }

      if (files.length >= opts.maxFiles || stats.totalBytes + size > opts.maxTotalBytes) {
        stats.skippedBudget += 1;
        stats.truncated = true;
        continue;
      }

      let content: string;
      try { content = fs.readFileSync(abs, 'utf8'); } catch { stats.skippedBinary += 1; continue; }
      const category: DirectoryFileCategory = nextInGit ? 'git'
        : nextInNodeModules ? 'node_modules'
          : nextInDot ? 'dot'
            : /\.html?$/i.test(rel) ? 'html'
              : /\.css$/i.test(rel) ? 'style'
                : /\.(?:m?js|cjs|jsx|tsx?)$/i.test(rel) ? 'script' : 'asset';
      files.push({ path: rel, content });
      categories[rel] = category;
      stats.importedFiles += 1;
      stats.totalBytes += size;
      if (category === 'git') stats.gitFiles += 1;
      else if (category === 'node_modules') stats.nodeModulesFiles += 1;
      else if (category === 'dot') stats.dotFiles += 1;
    }
  }

  // 按深度和路径排序返回，顶层 index.html / 主入口优先便于阅读
  files.sort((a, b) => {
    const da = a.path.split('/').length;
    const db = b.path.split('/').length;
    return (da - db) || a.path.localeCompare(b.path);
  });
  stats.durationMs = Number((performance.now() - started).toFixed(1));
  return {
    rootDir,
    rootName: path.basename(rootDir) || rootDir,
    files,
    categories,
    stats,
  };
}

/** 在已导入文件列表里挑选默认 HTML 入口（优先根 index.html，其次任意 index.html，再其次最浅的第一个 HTML）。 */
export function pickDirectoryEntryPath(paths: string[]): string | null {
  const htmls = paths.filter((p) => /\.html?$/i.test(p));
  if (htmls.length === 0) return null;
  const exact = htmls.find((p) => /^index\.html?$/i.test(p));
  if (exact) return exact;
  const sorted = [...htmls].sort((a, b) => (a.split('/').length - b.split('/').length) || a.localeCompare(b));
  const idx = sorted.find((p) => /\/index\.html?$/i.test(p));
  return idx || sorted[0];
}
