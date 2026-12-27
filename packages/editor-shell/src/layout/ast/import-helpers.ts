// 文件夹/多文件导入纯辅助函数：无 Node/DOM 依赖，可直接单测。
export type ImportedFileCategory = 'html' | 'style' | 'script' | 'git' | 'node_modules' | 'dot' | 'asset';

/** 处理浏览器 webkitRelativePath：去掉所选根目录名；但若根目录本身就是 .git / node_modules / .xxx 则保留根名。 */
export function normalizeDirRelativePath(webkitRelativePath: string, fromDir: boolean): string {
  const clean = (webkitRelativePath || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  if (!fromDir || !clean.includes('/')) return clean || 'index.html';
  const first = clean.slice(0, clean.indexOf('/'));
  if (first.startsWith('.') || first.toLowerCase() === 'node_modules') return clean;
  return clean.slice(first.length + 1);
}

export function inferImportCategory(relPath: string): ImportedFileCategory {
  const segs = relPath.toLowerCase().split('/');
  if (segs.includes('.git')) return 'git';
  if (segs.includes('node_modules')) return 'node_modules';
  if (segs.some((s) => s.startsWith('.'))) return 'dot';
  if (/\.html?$/i.test(relPath)) return 'html';
  if (/\.css$/i.test(relPath)) return 'style';
  if (/\.(?:m?js|cjs|jsx|tsx?)$/i.test(relPath)) return 'script';
  return 'asset';
}

/** 挑选 HTML 入口路径（可显式指定；默认根 index.html → 任意 index.html → 最浅的第一个 HTML）。 */
export function pickClientEntryPath(paths: string[], explicit?: string | null): string | null {
  if (explicit && paths.includes(explicit)) return explicit;
  const htmls = paths.filter((p) => /\.html?$/i.test(p));
  if (htmls.length === 0) return null;
  const exact = htmls.find((p) => /^index\.html?$/i.test(p));
  if (exact) return exact;
  const sorted = [...htmls].sort((a, b) => (a.split('/').length - b.split('/').length) || a.localeCompare(b));
  return sorted.find((p) => /\/index\.html?$/i.test(p)) || sorted[0];
}

/**
 * 为 importThirdPartyHtml（需做画布块抽取与 PostCSS/Acorn 解析）构造有界资产子集：
 * 防止导入含 node_modules 的大目录时把几千个 CSS/JS 拼起来做语法解析导致卡死；
 * 完整文件列表由编辑器单独全量保存，不受此子集影响。
 */
export function buildBoundedImportAssets<T extends { path: string; content: string }>(
  all: T[],
  entryPath: string | null,
  limits = { html: 20, css: 60, js: 60, maxSingleCssJs: 1_500_000 },
): T[] {
  const out: T[] = [];
  const seen = new Set<string>();
  const push = (f: T | undefined) => {
    if (f && !seen.has(f.path)) { seen.add(f.path); out.push(f); }
  };
  if (entryPath) push(all.find((f) => f.path === entryPath));
  let htmlCount = entryPath && /\.html?$/i.test(entryPath) ? 1 : 0;
  let cssCount = 0;
  let jsCount = 0;
  for (const f of all) {
    if (/\.html?$/i.test(f.path) && htmlCount < limits.html) { htmlCount += 1; push(f); continue; }
    if (f.content.length > limits.maxSingleCssJs) continue;
    if (/\.css$/i.test(f.path) && cssCount < limits.css) { cssCount += 1; push(f); continue; }
    if (/\.(?:m?js)$/i.test(f.path) && !/\.min\.js$/i.test(f.path) && jsCount < limits.js) { jsCount += 1; push(f); }
  }
  return out;
}
