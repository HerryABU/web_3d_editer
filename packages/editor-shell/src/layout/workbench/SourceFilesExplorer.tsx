import { useMemo, useState } from 'react';

export interface ExplorerFileEntry {
  path: string;
  category?: string;
}

export interface ExplorerImportSummary {
  rootName?: string;
  importedFiles: number;
  gitFiles: number;
  nodeModulesFiles: number;
  dotFiles: number;
  skippedBinary: number;
  skippedTooLarge?: number;
  skippedBudget?: number;
  prunedByFilter?: number;
}

export interface SourceFilesExplorerProps {
  files: ExplorerFileEntry[];
  activePath: string;
  categories?: Record<string, string>;
  summary?: ExplorerImportSummary | null;
  onOpenFile: (path: string) => void;
}

type CategoryFilter = 'all' | 'html' | 'code' | 'git' | 'node_modules' | 'dot';

function inferCategory(path: string): string {
  const segs = path.toLowerCase().split('/');
  if (segs.includes('.git')) return 'git';
  if (segs.includes('node_modules')) return 'node_modules';
  if (segs.some((s) => s.startsWith('.'))) return 'dot';
  if (/\.html?$/i.test(path)) return 'html';
  if (/\.(?:css|m?js|cjs|ts|jsx|tsx)$/i.test(path)) return 'code';
  return 'asset';
}

/** 已导入文件夹资源管理器：分组徽标（.git / node_modules / 点目录）、搜索与海量文件分批渲染。 */
export function SourceFilesExplorer({ files, activePath, categories = {}, summary, onOpenFile }: SourceFilesExplorerProps) {
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<CategoryFilter>('all');
  const [limit, setLimit] = useState(300);

  const counts = useMemo(() => {
    let git = 0, nm = 0, dot = 0, html = 0;
    for (const f of files) {
      const c = f.category || categories[f.path] || inferCategory(f.path);
      if (c === 'git') git += 1;
      else if (c === 'node_modules') nm += 1;
      else if (c === 'dot') dot += 1;
      if (/\.html?$/i.test(f.path)) html += 1;
    }
    return { git, nm, dot, html };
  }, [files, categories]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((f) => {
      if (q && !f.path.toLowerCase().includes(q)) return false;
      const c = f.category || categories[f.path] || inferCategory(f.path);
      if (catFilter === 'html') return /\.html?$/i.test(f.path);
      if (catFilter === 'code') return /\.(?:css|m?js|cjs|ts|jsx|tsx|json)$/i.test(f.path);
      if (catFilter === 'git') return c === 'git';
      if (catFilter === 'node_modules') return c === 'node_modules';
      if (catFilter === 'dot') return c === 'dot';
      return true;
    });
  }, [files, query, catFilter, categories]);

  const visible = filtered.slice(0, limit);

  return (
    <div className="wb-explorer" data-files-explorer>
      <div className="wb-explorer-summary" data-explorer-summary>
        <div className="wb-explorer-root" title={summary?.rootName || ''}>{summary?.rootName ? `根目录：${summary.rootName}` : '当前工作区文件'}</div>
        <div className="wb-explorer-stat-row">
          <span>总文件 <strong>{files.length}</strong></span>
          <span>HTML <strong>{counts.html}</strong></span>
          <span className="cat-git" title=".git 目录内已导入的文本文件数">.git <strong>{counts.git}</strong></span>
          <span className="cat-nm" title="node_modules 内已导入的文本文件数">node_modules <strong>{counts.nm}</strong></span>
          <span className="cat-dot" title=". 开头文件/目录（不含 .git）内已导入文件数">. 开头 <strong>{counts.dot}</strong></span>
        </div>
        {summary && (summary.skippedBinary > 0 || (summary.skippedTooLarge || 0) > 0 || (summary.skippedBudget || 0) > 0 || (summary.prunedByFilter || 0) > 0) && (
          <div className="wb-explorer-skips">
            跳过二进制 {summary.skippedBinary}
            {(summary.skippedTooLarge || 0) > 0 ? ` · 超单文件上限 ${summary.skippedTooLarge}` : ''}
            {(summary.skippedBudget || 0) > 0 ? ` · 超总预算 ${summary.skippedBudget}` : ''}
            {(summary.prunedByFilter || 0) > 0 ? ` · 按开关剪枝 ${summary.prunedByFilter}` : ''}
          </div>
        )}
      </div>
      <div className="wb-explorer-controls">
        <input
          type="search"
          className="wb-explorer-search"
          data-explorer-search
          placeholder="过滤文件路径（如 index.html / .git/config）…"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setLimit(300); }}
        />
        <div className="wb-explorer-chips">
          {([
            ['all', '全部'], ['html', 'HTML'], ['code', '代码/样式'], ['git', '.git'], ['node_modules', 'node_modules'], ['dot', '. 开头'],
          ] as Array<[CategoryFilter, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`wb-chip${catFilter === id ? ' active' : ''}`}
              data-explorer-cat={id}
              onClick={() => { setCatFilter(id); setLimit(300); }}
            >{label}</button>
          ))}
        </div>
      </div>
      <div className="wb-explorer-list" role="listbox">
        {visible.map((f) => {
          const c = f.category || categories[f.path] || inferCategory(f.path);
          const badgeText = c === 'git' ? '.git' : c === 'node_modules' ? 'npm' : c === 'dot' ? '.' : c === 'html' ? 'H' : '';
          return (
            <button
              key={f.path}
              type="button"
              role="option"
              aria-selected={f.path === activePath}
              className={`wb-explorer-row${f.path === activePath ? ' active' : ''}`}
              data-explorer-file={f.path}
              title={f.path}
              onClick={() => onOpenFile(f.path)}
            >
              {badgeText && <span className={`wb-explorer-badge badge-${c}`}>{badgeText}</span>}
              <span className="wb-explorer-path">{f.path}</span>
            </button>
          );
        })}
        {filtered.length === 0 && <div className="wb-empty-hint">没有匹配的文件</div>}
      </div>
      {filtered.length > visible.length && (
        <button type="button" className="wb-explorer-more" data-explorer-more onClick={() => setLimit((n) => n + 500)}>
          已显示 {visible.length} / {filtered.length} · 点击再显示 500 个
        </button>
      )}
    </div>
  );
}
