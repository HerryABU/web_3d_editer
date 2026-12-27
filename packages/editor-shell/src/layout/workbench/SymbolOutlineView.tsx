import { useMemo, useState } from 'react';
import type { CodeSymbolItem } from '@web3d/native-bridge/code';

const KIND_ICON: Record<CodeSymbolItem['kind'], { glyph: string; cls: string }> = {
  tag: { glyph: '<>', cls: 'ico-tag' },
  function: { glyph: 'ƒ', cls: 'ico-fn' },
  class: { glyph: 'C', cls: 'ico-cls' },
  variable: { glyph: 'V', cls: 'ico-var' },
  import: { glyph: '↓', cls: 'ico-imp' },
  export: { glyph: '↑', cls: 'ico-exp' },
  rule: { glyph: '{}', cls: 'ico-rule' },
  property: { glyph: '≡', cls: 'ico-prop' },
  doctype: { glyph: '!', cls: 'ico-tag' },
};

export function filterSymbolTree(items: readonly CodeSymbolItem[], query: string): CodeSymbolItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items as CodeSymbolItem[];
  const out: CodeSymbolItem[] = [];
  for (const item of items) {
    const kids = filterSymbolTree(item.children || [], q);
    const selfMatch = item.name.toLowerCase().includes(q) || (item.detail || '').toLowerCase().includes(q);
    if (selfMatch || kids.length > 0) {
      out.push(selfMatch && kids === item.children ? item : { ...item, children: selfMatch ? item.children : kids });
    }
  }
  return out;
}

export interface SymbolOutlineViewProps {
  symbols: CodeSymbolItem[];
  activeOffset?: number;
  onSelect: (item: CodeSymbolItem) => void;
  emptyHint?: string;
}

/** VS Code 大纲视图：符号树搜索过滤、展开折叠、当前位置同步高亮与点击跳转。 */
export function SymbolOutlineView(props: SymbolOutlineViewProps) {
  const { symbols, activeOffset = -1, onSelect, emptyHint = '当前文件未提取到符号' } = props;
  const [query, setQuery] = useState('');
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(() => new Set());
  const [maxNodes] = useState(3000);

  const filtered = useMemo(() => filterSymbolTree(symbols, query), [symbols, query]);
  let budget = maxNodes;
  const renderedRows: Array<{ item: CodeSymbolItem; depth: number; key: string; hasKids: boolean; collapsed: boolean }> = [];
  const stack: Array<{ item: CodeSymbolItem; depth: number; path: string }> = [];
  for (let i = filtered.length - 1; i >= 0; i -= 1) stack.push({ item: filtered[i], depth: 0, path: `${i}` });
  while (stack.length > 0 && budget > 0) {
    const { item, depth, path } = stack.pop()!;
    budget -= 1;
    const key = `${path}:${item.selectionStart}`;
    const hasKids = (item.children?.length || 0) > 0;
    const collapsed = query.trim() ? false : collapsedKeys.has(key);
    renderedRows.push({ item, depth, key, hasKids, collapsed });
    if (hasKids && !collapsed) {
      for (let i = item.children.length - 1; i >= 0; i -= 1) {
        stack.push({ item: item.children[i], depth: depth + 1, path: `${key}.${i}` });
      }
    }
  }

  return (
    <div className="wb-outline-view" data-code-outline>
      <div className="wb-side-search">
        <input
          placeholder="筛选符号（标签 / 函数 / 类）…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-code-outline-filter
        />
      </div>
      <div className="wb-outline-meta">共 {symbols.length} 个顶层符号{symbols.length > 0 ? ` · 渲染 ${renderedRows.length} 项` : ''}</div>
      <div className="wb-outline-list">
        {renderedRows.length === 0 && <div className="wb-empty-hint">{query ? '没有匹配的符号' : emptyHint}</div>}
        {renderedRows.map(({ item, depth, key, hasKids, collapsed }) => {
          const icon = KIND_ICON[item.kind] || KIND_ICON.variable;
          const isActive = activeOffset >= item.selectionStart && activeOffset <= item.selectionEnd;
          return (
            <div
              key={key}
              className={`wb-outline-row${isActive ? ' active' : ''}`}
              style={{ paddingLeft: `${8 + Math.min(depth, 18) * 12}px` }}
              data-outline-name={item.name}
              onClick={() => onSelect(item)}
              title={`${item.kind} · 偏移 ${item.start}..${item.end}`}
            >
              <button
                type="button"
                className={`wb-tree-chevron${hasKids ? '' : ' leaf'}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!hasKids) return;
                  setCollapsedKeys((prev) => {
                    const next = new Set(prev);
                    if (next.has(key)) next.delete(key); else next.add(key);
                    return next;
                  });
                }}
              >{hasKids ? (collapsed ? '▸' : '▾') : ''}</button>
              <span className={`wb-sym-icon ${icon.cls}`}>{icon.glyph}</span>
              <span className="wb-sym-name">{item.name}</span>
              {item.detail && <span className="wb-sym-detail">{item.detail}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
