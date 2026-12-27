/** 基于 UTF-16 偏移表与紧凑 token 数组的位置换算工具（纯计算，无 DOM 依赖）。 */

export function lineOfOffset(lineStarts: Uint32Array, pos: number): number {
  if (lineStarts.length === 0) return 0;
  let lo = 0, hi = lineStarts.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lineStarts[mid] <= pos) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(0, Math.min(lineStarts.length - 1, lo - 1));
}

export function offsetToLineCol(lineStarts: Uint32Array, pos: number): { line: number; col: number } {
  const line0 = lineOfOffset(lineStarts, pos);
  return { line: line0 + 1, col: pos - lineStarts[line0] + 1 };
}

export function offsetAtLineCol(lineStarts: Uint32Array, line0: number, col0: number, sourceLength: number): number {
  const l = Math.max(0, Math.min(lineStarts.length - 1, line0));
  return Math.max(0, Math.min(sourceLength, lineStarts[l] + Math.max(0, col0)));
}

export interface LineRange {
  start: number;
  end: number;
}

export function lineRangeOf(lineStarts: Uint32Array, line0: number, sourceLength: number): LineRange {
  const start = lineStarts[line0] ?? 0;
  const rawEnd = line0 + 1 < lineStarts.length ? lineStarts[line0 + 1] : sourceLength;
  // 去掉行尾 \r\n 或 \n 本身，仅保留内容区间（渲染层追加等宽换行）
  const end = rawEnd > start ? rawEnd : start;
  return { start, end };
}

export function trimLineEnd(source: string, start: number, end: number): number {
  let e = end;
  if (e > start && source.charCodeAt(e - 1) === 10) e -= 1;
  if (e > start && source.charCodeAt(e - 1) === 13) e -= 1;
  return e;
}

export interface TokenSpan {
  index: number;
  start: number;
  end: number;
  kind: number;
  state: number;
  flags: number;
}

export function readToken(tokens: Uint32Array, index: number): TokenSpan {
  const base = index * 4;
  const packed = tokens[base + 2] || 0;
  return {
    index,
    start: tokens[base] || 0,
    end: tokens[base + 1] || 0,
    kind: packed & 0xffff,
    state: (packed >>> 16) & 0xffff,
    flags: tokens[base + 3] || 0,
  };
}

/** 二分查找：返回第一个 end > pos 的 token 下标。 */
export function lowerBoundToken(tokens: Uint32Array, pos: number): number {
  let lo = 0, hi = tokens.length / 4;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (tokens[mid * 4 + 1] <= pos) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function tokenAtOffset(tokens: Uint32Array, pos: number): TokenSpan | null {
  const count = tokens.length / 4;
  if (count === 0) return null;
  const i = lowerBoundToken(tokens, pos);
  const pick = i < count ? i : count - 1;
  return readToken(tokens, pick);
}

/** 收集与 [start, end) 相交的 token（用于选区精确切分高亮）。 */
export function tokensInRange(tokens: Uint32Array, start: number, end: number): TokenSpan[] {
  const out: TokenSpan[] = [];
  const n = tokens.length / 4;
  for (let i = lowerBoundToken(tokens, start); i < n; i += 1) {
    const t = readToken(tokens, i);
    if (t.start >= end) break;
    if (t.end > start && t.end > t.start) out.push(t);
  }
  return out;
}

export interface BracketLink {
  partner: number;
  color: number;
  isOpen: boolean;
}

/** 构建字符位置 → 配对括号/着色索引（O(N) 构建一次，光标移动查询 O(1)）。 */
export function buildBracketIndex(brackets: Uint32Array): Map<number, BracketLink> {
  const map = new Map<number, BracketLink>();
  for (let i = 0; i + 3 < brackets.length; i += 4) {
    const open = brackets[i], close = brackets[i + 1], color = brackets[i + 3];
    map.set(open, { partner: close, color, isOpen: true });
    map.set(close, { partner: open, color, isOpen: false });
  }
  return map;
}

/** 查找在 pos 处起始或结束、且包含 pos 的最近 HTML 标签配对（用于 VS Code 匹配标签高亮）。 */
export function findTagPairAt(tagPairs: Uint32Array, pos: number): { openStart: number; openEnd: number; closeStart: number; closeEnd: number } | null {
  let best: { openStart: number; openEnd: number; closeStart: number; closeEnd: number } | null = null;
  for (let i = 0; i + 3 < tagPairs.length; i += 4) {
    const os = tagPairs[i], oe = tagPairs[i + 1], cs = tagPairs[i + 2], ce = tagPairs[i + 3];
    if (cs > 0 && pos >= cs && pos <= ce) {
      if (!best || cs >= best.closeStart) best = { openStart: os, openEnd: oe, closeStart: cs, closeEnd: ce };
    } else if (pos >= os && pos <= oe && ce > 0) {
      if (!best || os >= best.openStart) best = { openStart: os, openEnd: oe, closeStart: cs, closeEnd: ce };
    }
  }
  return best;
}

/** 计算 Tab/前导空格宽度（Tab 按 4 列估算）。 */
export function leadingColumns(text: string): number {
  let w = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === ' ') w += 1;
    else if (c === '\t') w += 4;
    else break;
  }
  return w;
}
