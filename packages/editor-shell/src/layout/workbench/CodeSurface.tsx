import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TOKEN_KIND_NAMES, type CodeTokenizeResult } from '@web3d/native-bridge/code';
import { Minimap } from './Minimap.tsx';
import {
  buildFoldIndex, buildLineSegments, computeVisibleLines,
  type ExtraHighlightRange,
} from './highlight-model.ts';
import {
  buildBracketIndex, findTagPairAt, leadingColumns, lineOfOffset, lineRangeOf,
  offsetToLineCol, tokenAtOffset, trimLineEnd,
} from './token-helpers.ts';

export const CODE_LINE_HEIGHT = 20;
const OVERSCAN = 16;
const EMPTY_U32 = new Uint32Array(0);
const EMPTY_FOLDS = new Set<number>();

export interface CodeRevealRequest {
  start: number;
  end: number;
  tick: number;
}

export interface CodeSurfaceDiagnostic {
  line: number;
  col: number;
  start?: number;
  end?: number;
  severity?: 'error' | 'warning' | 'info';
  message: string;
}

export interface CodeSurfaceProps {
  source: string;
  intel: CodeTokenizeResult | null;
  diagnostics?: CodeSurfaceDiagnostic[];
  editable?: boolean;
  onChangeSource?: (next: string) => void;
  /** 外部选区/映射高亮区间（AST 节点、符号、Token 或 C++ 映射区间） */
  selection?: { start: number; end: number } | null;
  selectionClassName?: string;
  reveal?: CodeRevealRequest | null;
  cursorOffset?: number;
  onCursorOffsetChange?: (offset: number) => void;
  onOffsetClick?: (offset: number) => void;
  showMinimap?: boolean;
  showFoldControls?: boolean;
  inputDataAttr?: string;
  surfaceDataAttr?: string;
}

function computeFallbackLineStarts(source: string): Uint32Array {
  const out: number[] = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) out.push(i + 1);
  }
  return new Uint32Array(out);
}

function offsetFromClientPoint(codeEl: HTMLElement, clientX: number, clientY: number): number | null {
  const doc = codeEl.ownerDocument as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null };
  if (typeof doc.caretRangeFromPoint === 'function') {
    const range = doc.caretRangeFromPoint(clientX, clientY);
    if (range && codeEl.contains(range.startContainer)) {
      const pre = doc.createRange();
      pre.selectNodeContents(codeEl);
      pre.setEnd(range.startContainer, range.startOffset);
      return pre.toString().length;
    }
  }
  // 退化回退：按文本节点字符中点查找
  const walker = doc.createTreeWalker(codeEl, NodeFilter.SHOW_TEXT);
  let acc = 0;
  let node = walker.nextNode();
  while (node) {
    const len = (node.textContent || '').length;
    if (len > 0) {
      const range = doc.createRange();
      for (let i = 0; i < len; i += 1) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rect = range.getBoundingClientRect();
        if (rect.width > 0 && clientX <= rect.left + rect.width / 2) return acc + i;
      }
    }
    acc += len;
    node = walker.nextNode();
  }
  return codeEl.textContent?.length ?? 0;
}

/** VS Code 风格高亮代码表面：虚拟滚动行渲染、行号槽、代码折叠、缩进参考线、括号/标签配对高亮与 Minimap。 */
export function CodeSurface(props: CodeSurfaceProps) {
  const {
    source, intel, diagnostics, editable = false, onChangeSource, selection, selectionClassName = 'wb-hl-range',
    reveal, cursorOffset = -1, onCursorOffsetChange, onOffsetClick,
    showMinimap = true, showFoldControls = true, inputDataAttr, surfaceDataAttr,
  } = props;

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const preLayerRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [viewportH, setViewportH] = useState(360);
  const [scrollTop, setScrollTop] = useState(0);
  const [editScroll, setEditScroll] = useState({ top: 0, left: 0 });
  const [charWidth, setCharWidth] = useState(7.8);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());
  const [localCursor, setLocalCursor] = useState(-1);
  const [dragRange, setDragRange] = useState<{ start: number; end: number } | null>(null);
  const [revealedLocal, setRevealedLocal] = useState<{ start: number; end: number } | null>(null);
  const lastRevealTick = useRef<number>(-1);

  const lineStarts = useMemo(
    () => (intel && intel.lineStarts.length > 0 ? intel.lineStarts : computeFallbackLineStarts(source)),
    [intel, source],
  );
  const lineCount = lineStarts.length;
  const tokens = intel?.tokens ?? EMPTY_U32;
  const folds = intel?.folds ?? EMPTY_U32;
  const brackets = intel?.brackets ?? EMPTY_U32;
  const tagPairs = intel?.tagPairs ?? EMPTY_U32;

  const foldIndex = useMemo(() => buildFoldIndex(folds), [folds]);
  const effectiveCollapsed = editable || !showFoldControls ? EMPTY_FOLDS : collapsed;
  const visible = useMemo(
    () => computeVisibleLines(lineCount, folds, effectiveCollapsed),
    [lineCount, folds, effectiveCollapsed],
  );

  const bracketIndex = useMemo(() => buildBracketIndex(brackets), [brackets]);
  const unmatchedPositions = useMemo(() => {
    const arr: number[] = [];
    if (intel?.unmatched) {
      for (let i = 0; i + 1 < intel.unmatched.length; i += 2) arr.push(intel.unmatched[i]);
    }
    arr.sort((a, b) => a - b);
    return arr;
  }, [intel?.unmatched]);

  const activeCursor = editable ? localCursor : (cursorOffset >= 0 ? cursorOffset : localCursor);

  useEffect(() => {
    setCollapsed((prev) => {
      let next: Set<number> | null = null;
      for (const line0 of prev) {
        if (line0 >= lineCount) { next = new Set(prev); next.delete(line0); }
      }
      return next || prev;
    });
  }, [lineCount]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => setViewportH(Math.max(80, el.clientHeight || 360));
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, []);

  useEffect(() => {
    const el = measureRef.current;
    if (el) {
      const w = el.getBoundingClientRect().width / 100;
      if (w > 2 && w < 30) setCharWidth(w);
    }
  }, []);

  // 请求跳转到区间：自动展开遮挡该区间的折叠并滚动居中
  useEffect(() => {
    if (!reveal || reveal.tick === lastRevealTick.current) return;
    lastRevealTick.current = reveal.tick;
    const target = Math.max(0, Math.min(source.length, reveal.start));
    const targetLine0 = lineOfOffset(lineStarts, target);
    if (showFoldControls && !editable) {
      setCollapsed((prev) => {
        const next = new Set(prev);
        for (const [startLine, list] of foldIndex) {
          for (const f of list) {
            if (f.startLine < targetLine0 && targetLine0 <= f.endLine) next.delete(startLine);
          }
        }
        return next;
      });
    }
    setLocalCursor(target);
    setRevealedLocal({ start: reveal.start, end: Math.max(reveal.start, reveal.end) });
    onCursorOffsetChange?.(target);
    requestAnimationFrame(() => {
      if (editable) {
        setEditScroll((prev) => ({ ...prev, top: Math.max(0, targetLine0 * CODE_LINE_HEIGHT - viewportH / 3) }));
      } else if (scrollRef.current) {
        scrollRef.current.scrollTop = Math.max(0, targetLine0 * CODE_LINE_HEIGHT - viewportH / 3);
      }
    });
  }, [reveal, lineStarts, source.length, foldIndex, editable, showFoldControls, viewportH, onCursorOffsetChange]);

  // 折叠展开后按真实可见行位置二次校正居中（非编辑模式）
  useEffect(() => {
    if (editable || !reveal || !scrollRef.current) return;
    const target = Math.max(0, Math.min(source.length, reveal.start));
    const targetLine0 = lineOfOffset(lineStarts, target);
    const rowIdx = visible.lines.indexOf(targetLine0);
    if (rowIdx >= 0) {
      const desired = Math.max(0, rowIdx * CODE_LINE_HEIGHT - viewportH / 3);
      if (Math.abs(scrollRef.current.scrollTop - desired) > CODE_LINE_HEIGHT) {
        scrollRef.current.scrollTop = desired;
        setScrollTop(desired);
      }
    }
  }, [visible.lines, editable, reveal, lineStarts, source.length, viewportH]);

  const toggleFold = useCallback((line0: number) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(line0)) next.delete(line0);
      else next.add(line0);
      return next;
    });
  }, []);

  const activeHighlightRange = selection && selection.end > selection.start
    ? { start: Math.max(0, selection.start), end: Math.min(source.length, selection.end) }
    : (revealedLocal && !selection ? revealedLocal : (dragRange && dragRange.end > dragRange.start ? dragRange : null));

  const matchInfo = useMemo(() => {
    if (activeCursor < 0) return { bracketPos: -1, partner: -1, color: 0, tag: null as ReturnType<typeof findTagPairAt> };
    const at = bracketIndex.get(activeCursor);
    const before = activeCursor > 0 ? bracketIndex.get(activeCursor - 1) : undefined;
    const link = at || before;
    const pos = link ? (at ? activeCursor : activeCursor - 1) : -1;
    const tag = findTagPairAt(tagPairs, activeCursor);
    return { bracketPos: pos, partner: link?.partner ?? -1, color: link?.color ?? 0, tag };
  }, [activeCursor, bracketIndex, tagPairs]);

  const gutterWidth = Math.max(52, String(Math.max(1, lineCount)).length * charWidth + 44);
  const effSelectionClass = selection ? selectionClassName : (dragRange && dragRange.end > dragRange.start ? 'wb-hl-select' : 'wb-hl-reveal');

  const extraRangesForLine = useCallback((start: number, end: number): ExtraHighlightRange[] => {
    const out: ExtraHighlightRange[] = [];
    if (activeHighlightRange && activeHighlightRange.end > start && activeHighlightRange.start < end) {
      out.push({
        start: Math.max(start, activeHighlightRange.start),
        end: Math.min(end, Math.max(activeHighlightRange.start + 1, activeHighlightRange.end)),
        className: effSelectionClass,
      });
    }
    if (matchInfo.partner >= start && matchInfo.partner < end) {
      out.push({ start: matchInfo.partner, end: matchInfo.partner + 1, className: `wb-bracket-match br-${matchInfo.color}` });
    }
    if (matchInfo.bracketPos >= start && matchInfo.bracketPos < end) {
      out.push({ start: matchInfo.bracketPos, end: matchInfo.bracketPos + 1, className: `wb-bracket-match br-${matchInfo.color}` });
    }
    if (matchInfo.tag) {
      const t = matchInfo.tag;
      if (t.openStart < end && t.openEnd > start) out.push({ start: Math.max(start, t.openStart), end: Math.min(end, t.openEnd), className: 'wb-tag-match' });
      if (t.closeStart > 0 && t.closeStart < end && t.closeEnd > start) out.push({ start: Math.max(start, t.closeStart), end: Math.min(end, t.closeEnd), className: 'wb-tag-match' });
    }
    if (unmatchedPositions.length > 0) {
      for (const p of unmatchedPositions) {
        if (p >= end) break;
        if (p >= start) out.push({ start: p, end: p + 1, className: 'wb-bracket-err' });
      }
    }
    return out;
  }, [activeHighlightRange, effSelectionClass, matchInfo, unmatchedPositions]);

  // 诊断标错索引：按起始行归集波浪线区间与悬停说明（预切片到单行，避免跨行区间污染后续行）
  const diagLineMap = useMemo(() => {
    const map = new Map<number, { level: 1 | 2; ranges: ExtraHighlightRange[]; messages: string[] }>();
    if (!diagnostics || diagnostics.length === 0) return map;
    for (const item of diagnostics.slice(0, 2000)) {
      const l0Guess = Math.max(0, Math.min(Math.max(0, lineStarts.length - 1), (item.line || 1) - 1));
      const s = typeof item.start === 'number'
        ? Math.max(0, Math.min(source.length, item.start))
        : Math.max(0, Math.min(source.length, (lineStarts[l0Guess] || 0) + Math.max(0, (item.col || 1) - 1)));
      const l0 = lineOfOffset(lineStarts, s);
      const rawL = lineRangeOf(lineStarts, l0, source.length);
      const lineEnd = Math.max(rawL.start, trimLineEnd(source, rawL.start, rawL.end));
      const e = Math.min(Math.max(s + 1, typeof item.end === 'number' ? item.end : s + 1), lineEnd > s ? lineEnd : Math.min(source.length, s + 1));
      const entry = map.get(l0) || { level: 1 as const, ranges: [], messages: [] };
      const isErr = item.severity === 'error';
      const nextLevel = Math.max(entry.level, isErr ? 2 : 1) as 1 | 2;
      if (entry.ranges.length < 60) entry.ranges.push({ start: s, end: Math.max(s + (e <= s && s < source.length ? 1 : 0), e), className: isErr ? 'wb-squiggle-error' : 'wb-squiggle-warn' });
      if (entry.messages.length < 8) entry.messages.push(`${isErr ? '✗ 错误' : '⚠ 警告'}：${item.message}（第 ${item.line} 行第 ${item.col} 列）`);
      map.set(l0, { level: nextLevel, ranges: entry.ranges, messages: entry.messages });
    }
    return map;
  }, [diagnostics, lineStarts, source]);

  const renderLineRow = (line0: number, rowIndex: number, positionMode: 'absolute' | 'flow', offsetTop?: number) => {
    const raw = lineRangeOf(lineStarts, line0, source.length);
    const end = trimLineEnd(source, raw.start, raw.end);
    const lineDiag = diagLineMap.get(line0);
    const lineExtras = lineDiag
      ? [...extraRangesForLine(raw.start, Math.max(raw.start, end)), ...lineDiag.ranges]
      : extraRangesForLine(raw.start, Math.max(raw.start, end));
    const segs = buildLineSegments(source, tokens, raw.start, raw.end, lineExtras);
    const foldable = foldIndex.get(line0);
    const isFolded = !editable && effectiveCollapsed.has(line0);
    const isCurrent = activeCursor >= 0 && lineOfOffset(lineStarts, Math.min(source.length, activeCursor)) === line0;
    const lineText = source.slice(raw.start, end);
    const indentCols = leadingColumns(lineText);
    const style: React.CSSProperties = positionMode === 'absolute'
      ? { top: (offsetTop ?? rowIndex) * CODE_LINE_HEIGHT, height: CODE_LINE_HEIGHT }
      : { height: CODE_LINE_HEIGHT };
    return (
      <div
        key={line0}
        className={`wb-code-line${isCurrent ? ' wb-current-line' : ''}${lineDiag ? (lineDiag.level === 2 ? ' wb-diag-line-error' : ' wb-diag-line-warn') : ''}`}
        style={style}
        data-line-number={line0 + 1}
        {...(lineDiag ? { 'data-diag-severity': lineDiag.level === 2 ? 'error' : 'warning', title: lineDiag.messages.join('\n') } : {})}
      >
        <div className="wb-code-gutter" style={{ width: gutterWidth, minWidth: gutterWidth }}>
          {showFoldControls && foldable && foldable.length > 0 && !editable ? (
            <button
              type="button"
              className={`wb-fold-btn${isFolded ? ' collapsed' : ''}`}
              title={isFolded ? '展开折叠块' : '折叠代码块'}
              onClick={(e) => { e.stopPropagation(); toggleFold(line0); }}
            >{isFolded ? '▸' : '▾'}</button>
          ) : <span className="wb-fold-spacer" />}
          <span className="wb-line-no">{line0 + 1}</span>
        </div>
        <span className="wb-line-code">
          {indentCols >= 4 && (
            <span
              className="wb-indent-strip"
              style={{
                width: indentCols * charWidth,
                backgroundSize: `${4 * charWidth}px 100%`,
              }}
            />
          )}
          {segs.length === 0 ? '\u00a0' : segs.map((seg, i) => (
            <span key={`${seg.start}:${i}`} className={seg.classes.join(' ')}>{source.slice(seg.start, seg.end)}</span>
          ))}
          {isFolded && foldable?.[0] && (
            <span className="wb-fold-tail">  ⋯ 已折叠 {foldable[0].endLine - foldable[0].startLine} 行（点击行号旁箭头展开）</span>
          )}
          {segs.length > 0 && line0 === lineCount - 1 && source.endsWith('\n') ? '' : null}
        </span>
      </div>
    );
  };

  const handleBrowseClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest('.wb-line-code') as HTMLElement | null;
    if (!target) return;
    const line0 = Number((target.closest('[data-line-number]') as HTMLElement | null)?.dataset.lineNumber || '1') - 1;
    const range = lineRangeOf(lineStarts, Math.max(0, line0), source.length);
    const local = offsetFromClientPoint(target, e.clientX, e.clientY) ?? 0;
    const offset = Math.max(range.start, Math.min(trimLineEnd(source, range.start, range.end), range.start + local));
    setLocalCursor(offset);
    setRevealedLocal(null);
    setDragRange(null);
    onCursorOffsetChange?.(offset);
    onOffsetClick?.(offset);
  };

  const handleBrowseMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = (e.target as HTMLElement).closest('.wb-line-code') as HTMLElement | null;
    if (!target) return;
    const line0 = Number((target.closest('[data-line-number]') as HTMLElement | null)?.dataset.lineNumber || '1') - 1;
    const range = lineRangeOf(lineStarts, Math.max(0, line0), source.length);
    const startOff = range.start + Math.max(0, offsetFromClientPoint(target, e.clientX, e.clientY) ?? 0);
    let moved = false;
    const onMove = (ev: MouseEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.wb-line-code') as HTMLElement | null;
      if (!el) return;
      const l0 = Number((el.closest('[data-line-number]') as HTMLElement | null)?.dataset.lineNumber || '1') - 1;
      const r = lineRangeOf(lineStarts, Math.max(0, l0), source.length);
      const off = Math.max(0, Math.min(source.length, r.start + (offsetFromClientPoint(el, ev.clientX, ev.clientY) ?? 0)));
      if (Math.abs(off - startOff) > 1) moved = true;
      if (moved) setDragRange(off >= startOff ? { start: startOff, end: off } : { start: off, end: startOff });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setTimeout(() => { if (!moved) setDragRange(null); }, 0);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleBrowseKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (activeCursor < 0) return;
    let next = activeCursor;
    const line0 = lineOfOffset(lineStarts, activeCursor);
    if (e.key === 'ArrowLeft') next = Math.max(0, activeCursor - 1);
    else if (e.key === 'ArrowRight') next = Math.min(source.length, activeCursor + 1);
    else if (e.key === 'ArrowDown') next = lineStarts[Math.min(lineCount - 1, line0 + 1)] ?? source.length;
    else if (e.key === 'ArrowUp') next = lineStarts[Math.max(0, line0 - 1)] ?? 0;
    else if (e.key === 'Home') next = lineStarts[line0] ?? 0;
    else if (e.key === 'End') { const r = lineRangeOf(lineStarts, line0, source.length); next = trimLineEnd(source, r.start, r.end); }
    else return;
    e.preventDefault();
    setLocalCursor(next);
    onCursorOffsetChange?.(next);
  };

  const cursorToken = activeCursor >= 0 ? tokenAtOffset(tokens, activeCursor) : null;
  const cursorLineCol = activeCursor >= 0 ? offsetToLineCol(lineStarts, Math.min(source.length, activeCursor)) : null;

  // 编辑模式：计算当前可见行号范围
  const editFirstLine = Math.max(0, Math.floor(editScroll.top / CODE_LINE_HEIGHT) - OVERSCAN);
  const editLastLine = Math.min(lineCount - 1, Math.ceil((editScroll.top + viewportH) / CODE_LINE_HEIGHT) + OVERSCAN);
  const browseFirst = Math.max(0, Math.floor(scrollTop / CODE_LINE_HEIGHT) - OVERSCAN);
  const browseLast = Math.min(visible.lines.length - 1, Math.ceil((scrollTop + viewportH) / CODE_LINE_HEIGHT) + OVERSCAN);

  return (
    <div
      className={`wb-code-surface${editable ? ' mode-edit' : ' mode-browse'}`}
      ref={hostRef}
      data-code-surface={surfaceDataAttr || (editable ? 'edit' : 'highlight')}
      data-token-count={intel?.tokenCount ?? tokens.length / 4}
      data-fold-count={foldIndex.size}
    >
      <span ref={measureRef} className="wb-char-measure" aria-hidden="true">{'0'.repeat(100)}</span>
      <div className="wb-code-main">
        {editable ? (
          <div className="wb-edit-host">
            <div className="wb-edit-pre" ref={preLayerRef} aria-hidden="true">
              <div style={{ transform: `translate(${-editScroll.left}px, ${-editScroll.top}px)` }} className="wb-pre-translate">
                {Array.from({ length: Math.max(0, editLastLine - editFirstLine + 1) }, (_, k) => editFirstLine + k)
                  .map((line0) => renderLineRow(line0, line0, 'flow'))}
              </div>
            </div>
            <div className="wb-edit-gutter" style={{ width: gutterWidth }} aria-hidden="true">
              <div style={{ transform: `translateY(${-editScroll.top}px)` }}>
                {Array.from({ length: Math.max(0, editLastLine - editFirstLine + 1) }, (_, k) => editFirstLine + k).map((line0) => {
                  const isCurrent = lineOfOffset(lineStarts, localCursor >= 0 ? localCursor : 0) === line0;
                  return (
                    <div
                      key={line0}
                      className={`wb-edit-gutter-line${isCurrent ? ' active' : ''}`}
                      style={{ height: CODE_LINE_HEIGHT, lineHeight: `${CODE_LINE_HEIGHT}px`, width: gutterWidth }}
                    >{line0 + 1}</div>
                  );
                })}
              </div>
            </div>
            <textarea
              className="wb-code-textarea"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              wrap="off"
              style={{ paddingLeft: gutterWidth, lineHeight: `${CODE_LINE_HEIGHT}px` }}
              value={source}
              data-ast-source={inputDataAttr === 'data-ast-source' ? '' : undefined}
              data-code-editor={inputDataAttr === 'data-code-editor' ? '' : undefined}
              onChange={(e) => { setLocalCursor(e.target.selectionStart); onChangeSource?.(e.target.value); }}
              onSelect={(e) => setLocalCursor(e.currentTarget.selectionStart)}
              onScroll={(e) => setEditScroll({ top: e.currentTarget.scrollTop, left: e.currentTarget.scrollLeft })}
            />
          </div>
        ) : (
          <>
            <div
              className="wb-code-scroll"
              ref={scrollRef}
              tabIndex={0}
              onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
              onClick={handleBrowseClick}
              onMouseDown={handleBrowseMouseDown}
              onKeyDown={handleBrowseKeyDown}
            >
              <div className="wb-code-virtual" style={{ height: visible.lines.length * CODE_LINE_HEIGHT }}>
                {visible.lines.length === 0 ? (
                  <div className="wb-code-empty">（空文件或全部行已折叠）</div>
                ) : Array.from({ length: Math.max(0, browseLast - browseFirst + 1) }, (_, k) => browseFirst + k)
                  .filter((r) => r < visible.lines.length)
                  .map((rowIdx) => renderLineRow(visible.lines[rowIdx], rowIdx, 'absolute'))}
              </div>
            </div>
            {showMinimap && (
              <Minimap
                source={source}
                tokens={tokens}
                lineStarts={lineStarts}
                visibleLines={visible.lines}
                scrollTop={scrollTop}
                viewportHeight={viewportH}
                totalHeight={visible.lines.length * CODE_LINE_HEIGHT}
                highlightRange={activeHighlightRange}
                onScrollTo={(top) => {
                  if (scrollRef.current) scrollRef.current.scrollTop = top;
                  setScrollTop(top);
                }}
              />
            )}
          </>
        )}
      </div>
      {visible.hiddenCount > 0 && (
        <div className="wb-fold-banner">{visible.hiddenCount} 行已折叠（共 {foldIndex.size} 个可折叠区域）· <button type="button" onClick={() => setCollapsed(new Set())}>全部展开</button></div>
      )}
      <span className="wb-sr-only" data-cursor-token={cursorToken ? TOKEN_KIND_NAMES[cursorToken.kind] : ''} data-cursor-pos={cursorLineCol ? `${cursorLineCol.line}:${cursorLineCol.col}` : ''}>
        {cursorToken ? TOKEN_KIND_NAMES[cursorToken.kind] : ''}
      </span>
    </div>
  );
}
