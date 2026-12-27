import { useMemo, useState } from 'react';
import { TOKEN_KIND_COUNT, TOKEN_KIND_NAMES, TOKEN_STATE_NAMES } from '@web3d/native-bridge/code';
import type { CodeIntelligence } from '../../app/code-intel-client.ts';
import { lowerBoundToken, offsetToLineCol, readToken } from './token-helpers.ts';

const MAX_ROWS_SHOWN = 240;

export interface TokenStreamViewProps {
  intel: CodeIntelligence;
  source: string;
  cursorOffset?: number;
  onInspectRange: (start: number, end: number) => void;
  compact?: boolean;
}

/** Token 流可视化：22 类词法直方图、过滤检索、UTF-16 区间与行列号、点击联动编辑器定位。 */
export function TokenStreamView(props: TokenStreamViewProps) {
  const { intel, source, cursorOffset = 0, onInspectRange } = props;
  const [kindFilter, setKindFilter] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [pageAnchor, setPageAnchor] = useState<number | null>(null);

  const totalTokens = intel.tokens.length / 4;
  const anchorOffset = pageAnchor ?? Math.max(0, Math.min(source.length, cursorOffset));
  const anchorIndex = lowerBoundToken(intel.tokens, anchorOffset);

  const rows = useMemo(() => {
    const q = query.trim();
    const out: Array<ReturnType<typeof readToken> & { text: string; line: number; col: number }> = [];
    if (kindFilter === null && !q) {
      const startIdx = Math.max(0, anchorIndex - Math.floor(MAX_ROWS_SHOWN / 2));
      for (let i = startIdx; i < totalTokens && out.length < MAX_ROWS_SHOWN; i += 1) {
        const t = readToken(intel.tokens, i);
        const loc = offsetToLineCol(intel.lineStarts, t.start);
        out.push({ ...t, text: source.slice(t.start, t.end).replace(/\s+/g, ' ').slice(0, 48), line: loc.line, col: loc.col });
      }
      return { list: out, fromIndex: startIdx };
    }
    // 过滤模式：从锚点附近向后扫描（上限 8 万个 Token）
    let i = Math.max(0, anchorIndex - 2000);
    const endScan = Math.min(totalTokens, i + 80000);
    for (; i < endScan && out.length < MAX_ROWS_SHOWN; i += 1) {
      const t = readToken(intel.tokens, i);
      if (kindFilter !== null && t.kind !== kindFilter) continue;
      const raw = source.slice(t.start, t.end);
      if (q && !raw.toLowerCase().includes(q.toLowerCase())) continue;
      const loc = offsetToLineCol(intel.lineStarts, t.start);
      out.push({ ...t, text: raw.replace(/\s+/g, ' ').slice(0, 48), line: loc.line, col: loc.col });
    }
    return { list: out, fromIndex: i };
  }, [intel.tokens, intel.lineStarts, source, anchorIndex, kindFilter, query, totalTokens]);

  const histogram = useMemo(() => {
    const max = Math.max(1, ...Array.from(intel.kindCounts || []));
    return TOKEN_KIND_NAMES.map((name, idx) => ({
      idx, name, count: intel.kindCounts?.[idx] || 0, ratio: (intel.kindCounts?.[idx] || 0) / Math.max(1, intel.tokenCount),
      heightPct: ((intel.kindCounts?.[idx] || 0) / max) * 100,
    }));
  }, [intel.kindCounts, intel.tokenCount]);

  const topKinds = histogram.filter((h) => h.count > 0).sort((a, b) => b.count - a.count).slice(0, 8);

  return (
    <div className="wb-token-view" data-code-tokens-view>
      <div className="wb-token-hist-box">
        <div className="wb-token-hist-head">
          <span>词法 Token 分布（{intel.tokenCount} 个 · 截断 {intel.truncated ? '是' : '否'}）</span>
          {(kindFilter !== null || query) && <button type="button" onClick={() => { setKindFilter(null); setQuery(''); }}>清除过滤</button>}
        </div>
        <div className="wb-token-bars">
          {histogram.map((h) => (
            <button
              key={h.name}
              type="button"
              className={`wb-token-bar tk-bg-${h.name}${kindFilter === h.idx ? ' active' : ''}`}
              style={{ height: `${Math.max(h.count > 0 ? 4 : 1, h.heightPct)}%` }}
              title={`${h.name}: ${h.count} (${(h.ratio * 100).toFixed(1)}%) — 点击过滤`}
              onClick={() => setKindFilter((prev) => (prev === h.idx ? null : h.idx))}
              data-kind-bar={h.name}
            />
          ))}
        </div>
        <div className="wb-token-top-chips">
          {topKinds.map((h) => (
            <button
              key={h.name}
              type="button"
              className={`wb-kind-chip${kindFilter === h.idx ? ' active' : ''}`}
              onClick={() => setKindFilter((prev) => (prev === h.idx ? null : h.idx))}
            >
              <i className={`tk-bg-${h.name}`} />{h.name}<span>{h.count}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="wb-token-toolbar">
        <input placeholder="在 Token 文本中检索…" value={query} onChange={(e) => setQuery(e.target.value)} data-code-token-filter />
        <span className="wb-token-range-label">
          {kindFilter !== null ? `筛选 ${TOKEN_KIND_NAMES[kindFilter]} · ` : ''}
          显示 {rows.list.length} 条（窗口起点 #{anchorIndex} / {totalTokens}）
        </span>
        <div className="wb-token-page-btns">
          <button type="button" disabled={kindFilter !== null || Boolean(query)} onClick={() => setPageAnchor(Math.max(0, anchorIndex - MAX_ROWS_SHOWN + 20) < intel.lineStarts[0] ? 0 : (intel.tokens[Math.max(0, anchorIndex - MAX_ROWS_SHOWN)] ?? 0))}>上一页</button>
          <button type="button" onClick={() => setPageAnchor(null)}>回到光标</button>
          <button type="button" disabled={kindFilter !== null || Boolean(query)} onClick={() => setPageAnchor(intel.tokens[Math.min(totalTokens - 1, anchorIndex + MAX_ROWS_SHOWN - 20) * 4] ?? source.length)}>下一页</button>
        </div>
      </div>
      <div className="wb-token-table-wrap">
        <table className="wb-token-table">
          <thead>
            <tr><th>#</th><th>Kind</th><th>State</th><th>UTF-16</th><th>行列</th><th>预览</th></tr>
          </thead>
          <tbody>
            {rows.list.map((t) => {
              const selected = cursorOffset >= t.start && cursorOffset <= t.end;
              return (
                <tr
                  key={t.index}
                  className={selected ? 'active' : ''}
                  onClick={() => onInspectRange(t.start, t.end)}
                  data-token-index={t.index}
                >
                  <td>{t.index}</td>
                  <td><span className={`tk tk-${TOKEN_KIND_NAMES[t.kind]}`}>●</span> {TOKEN_KIND_NAMES[t.kind]}</td>
                  <td>{TOKEN_STATE_NAMES[t.state] || t.state}</td>
                  <td>{t.start}..{t.end}</td>
                  <td>L{t.line}:{t.col}</td>
                  <td className="wb-token-preview" title={source.slice(t.start, t.end).slice(0, 200)}>{t.text}{t.flags & 1 ? ' ⚠未闭合' : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export { TOKEN_KIND_COUNT };
