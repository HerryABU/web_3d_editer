import { useMemo, useState } from 'react';
import type { CodeSurfaceDiagnostic } from './CodeSurface.tsx';

export interface ProblemItem extends CodeSurfaceDiagnostic {
  code?: string;
  source?: string;
}

export interface ProblemsViewProps {
  items: ProblemItem[];
  onJump?: (item: ProblemItem) => void;
  truncatedNote?: string;
}

/** VS Code 风格「问题」面板：错误/警告过滤、中文原因说明、行列号与点击跳转定位。 */
export function ProblemsView({ items, onJump, truncatedNote }: ProblemsViewProps) {
  const [filter, setFilter] = useState<'all' | 'error' | 'warning'>('all');
  const errorCount = useMemo(() => items.filter((i) => i.severity === 'error').length, [items]);
  const warningCount = useMemo(() => items.filter((i) => i.severity === 'warning').length, [items]);
  const filtered = useMemo(() => {
    if (filter === 'error') return items.filter((i) => i.severity === 'error');
    if (filter === 'warning') return items.filter((i) => i.severity === 'warning');
    return items;
  }, [items, filter]);

  return (
    <div className="wb-problems-view" data-problems-view>
      <div className="wb-problems-toolbar">
        <button type="button" className={filter === 'all' ? 'active' : ''} data-problems-filter="all" onClick={() => setFilter('all')}>
          全部 {items.length}
        </button>
        <button type="button" className={`prob-err${filter === 'error' ? ' active' : ''}`} data-problems-filter="error" onClick={() => setFilter('error')}>
          ✗ 错误 {errorCount}
        </button>
        <button type="button" className={`prob-warn${filter === 'warning' ? ' active' : ''}`} data-problems-filter="warning" onClick={() => setFilter('warning')}>
          ⚠ 警告 {warningCount}
        </button>
        <span className="wb-problems-tip">HTML 已按 WHATWG 规范容错解析，点击条目跳转到错误位置并选中区间</span>
      </div>
      {filtered.length === 0 ? (
        <div className="wb-empty-hint" data-problems-empty>
          {items.length === 0 ? '✓ 未发现 HTML/脚本/样式语法错误或结构问题' : '当前过滤条件下没有问题条目'}
        </div>
      ) : (
        <div className="wb-problems-list">
          {filtered.map((item, idx) => (
            <button
              key={`${item.line}:${item.col}:${item.code || ''}:${idx}`}
              type="button"
              className={`wb-problem-row sev-${item.severity || 'info'}`}
              data-problem-row={idx}
              data-problem-code={item.code || ''}
              onClick={() => onJump?.(item)}
              title={`${item.message}\n位置：第 ${item.line} 行第 ${item.col} 列 · 来源 ${item.source || 'kernel'} · 点击定位`}
            >
              <span className="wb-prob-icon">{item.severity === 'error' ? '✗' : item.severity === 'warning' ? '⚠' : 'ℹ'}</span>
              <span className="wb-prob-source">{item.source || 'kernel'}</span>
              <span className="wb-prob-msg">{item.message}{item.code && !item.message.includes(item.code) ? ` [${item.code}]` : ''}</span>
              <span className="wb-prob-pos">{item.line}:{item.col}</span>
            </button>
          ))}
          {truncatedNote && <div className="wb-problems-more-note">{truncatedNote}</div>}
        </div>
      )}
    </div>
  );
}
