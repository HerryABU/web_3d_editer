/** 代码高亮/折叠/映射定位的纯计算模型（零 DOM 依赖，可在 Node 测试中直接验证）。 */
import { TOKEN_KIND, TOKEN_KIND_NAMES, type CodeSymbolItem } from '@web3d/native-bridge/code';
import { tokensInRange, trimLineEnd } from './token-helpers.ts';

export interface FoldRegion {
  startLine: number;
  endLine: number;
  kind: number;
}

export interface ExtraHighlightRange {
  start: number;
  end: number;
  className: string;
}

export interface LineSegment {
  start: number;
  end: number;
  kind: number;
  classes: string[];
}

/** 将 stride=3 的折叠区间索引为 startLine0 → 折叠区域列表。 */
export function buildFoldIndex(folds: Uint32Array): Map<number, FoldRegion[]> {
  const map = new Map<number, FoldRegion[]>();
  for (let i = 0; i + 2 < folds.length; i += 3) {
    const startLine = folds[i], endLine = folds[i + 1];
    if (endLine <= startLine) continue;
    const list = map.get(startLine);
    const item: FoldRegion = { startLine, endLine, kind: folds[i + 2] };
    if (list) list.push(item);
    else map.set(startLine, [item]);
  }
  for (const list of map.values()) list.sort((a, b) => b.endLine - a.endLine);
  return map;
}

/** 给定已折叠的起始行集合，计算仍然可见的原始行号序列（0-based）。 */
export function computeVisibleLines(
  lineCount: number,
  folds: Uint32Array,
  collapsed: ReadonlySet<number>,
): { lines: number[]; hiddenCount: number } {
  const intervals: Array<[number, number]> = [];
  if (collapsed.size > 0) {
    for (let i = 0; i + 2 < folds.length; i += 3) {
      const s = folds[i], e = folds[i + 1];
      if (collapsed.has(s) && e > s) intervals.push([s + 1, Math.min(lineCount - 1, e)]);
    }
    intervals.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  }
  const merged: Array<[number, number]> = [];
  for (const iv of intervals) {
    const last = merged[merged.length - 1];
    if (last && iv[0] <= last[1] + 1) last[1] = Math.max(last[1], iv[1]);
    else merged.push([iv[0], iv[1]]);
  }
  const lines: number[] = [];
  let mi = 0;
  for (let line = 0; line < lineCount; line += 1) {
    while (mi < merged.length && line > merged[mi][1]) mi += 1;
    if (mi < merged.length && line >= merged[mi][0]) continue;
    lines.push(line);
  }
  return { lines, hiddenCount: lineCount - lines.length };
}

/**
 * 把一行源码切分为不重叠的带样式区间序列。
 * 相邻空白（Rust 词法器跳过的间隙）以 plain token 补齐，保证拼接后等于原始行文本。
 */
export function buildLineSegments(
  source: string,
  tokens: Uint32Array,
  rawLineStart: number,
  rawLineEnd: number,
  extraRanges: readonly ExtraHighlightRange[] = [],
): LineSegment[] {
  const lineStart = Math.max(0, Math.min(source.length, rawLineStart));
  const lineEnd = Math.max(lineStart, Math.min(source.length, trimLineEnd(source, lineStart, rawLineEnd)));
  if (lineEnd === lineStart) return [];
  const boundarySet = new Set<number>([lineStart, lineEnd]);
  const lineTokens = tokensInRange(tokens, lineStart, lineEnd);
  for (const t of lineTokens) {
    const s = Math.max(lineStart, t.start), e = Math.min(lineEnd, t.end);
    if (s > lineStart) boundarySet.add(s);
    if (e < lineEnd) boundarySet.add(e);
  }
  for (const r of extraRanges) {
    if (r.end <= lineStart || r.start >= lineEnd || r.end <= r.start) continue;
    const s = Math.max(lineStart, r.start), e = Math.min(lineEnd, r.end);
    if (s > lineStart) boundarySet.add(s);
    if (e < lineEnd) boundarySet.add(e);
  }
  const bounds = Array.from(boundarySet).sort((a, b) => a - b);
  const out: LineSegment[] = [];
  let ti = 0;
  for (let i = 0; i + 1 < bounds.length; i += 1) {
    const a = bounds[i], b = bounds[i + 1];
    if (b <= a) continue;
    while (ti < lineTokens.length && lineTokens[ti].end <= a) ti += 1;
    const tok = lineTokens[ti];
    let kind: number = TOKEN_KIND.PLAIN;
    let flags = 0;
    if (tok && tok.start <= a && tok.end >= b) { kind = tok.kind; flags = tok.flags; }
    const classes = [`tk-${TOKEN_KIND_NAMES[kind] || 'plain'}`];
    if (flags & 1) classes.push('tk-unclosed');
    for (const r of extraRanges) {
      if (r.start <= a && r.end >= b) classes.push(r.className);
    }
    const prev = out[out.length - 1];
    if (prev && prev.kind === kind && prev.classes.join(' ') === classes.join(' ') && prev.end === a) {
      prev.end = b;
    } else {
      out.push({ start: a, end: b, kind, classes });
    }
  }
  return out;
}

/** 二分定位包含 offset 的最深层（区间最小）AST 生成映射（mappings 已按 start 升序、end 降序排序）。 */
export function mappingAtOffset(
  mappings: readonly { id: string; start: number; end: number }[],
  offset: number,
): { id: string; start: number; end: number } | null {
  let lo = 0, hi = mappings.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (mappings[mid].start <= offset) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo - 1; i >= 0; i -= 1) {
    const m = mappings[i];
    if (m.start <= offset && offset < m.end) return m;
    if (m.start === offset && m.end === offset) return m;
  }
  // 允许行尾边界位置回退匹配以 offset=end 结尾的区间（例如点击标签尾部）
  for (let i = lo - 1; i >= 0 && i >= lo - 256; i -= 1) {
    const m = mappings[i];
    if (m.end === offset && m.start < offset) return m;
  }
  return null;
}

export function mappingForNodeId(
  mappings: readonly { id: string; start: number; end: number }[],
  id: string | null,
): { id: string; start: number; end: number } | null {
  if (!id) return null;
  for (const m of mappings) if (m.id === id) return m;
  return null;
}

export interface BreadcrumbItem {
  id: string | number | null;
  label: string;
  start: number;
  end: number;
}

export function truncateBreadcrumbs(items: BreadcrumbItem[], max = 8): BreadcrumbItem[] {
  if (items.length <= max) return items;
  return [...items.slice(0, 2), { id: null, label: '…', start: 0, end: 0 }, ...items.slice(items.length - (max - 3))];
}

interface AstCrumbNodeLike {
  id: string;
  parentId?: string | null;
  kind: string;
  name?: string;
  attrs?: Array<{ name: string; value: string }>;
  range: { start: number; end: number };
}

export function buildAstBreadcrumbs(
  index: Map<string, AstCrumbNodeLike>,
  selectedId: string | null,
  max = 8,
): BreadcrumbItem[] {
  const chain: BreadcrumbItem[] = [];
  const seen = new Set<string>();
  let cur = selectedId ? index.get(selectedId) || null : null;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (cur.kind === 'element') {
      const idAttr = cur.attrs?.find((a) => a.name.toLowerCase() === 'id')?.value;
      chain.push({ id: cur.id, label: `<${cur.name}>${idAttr ? `#${idAttr}` : ''}`, start: cur.range.start, end: cur.range.end });
    } else if (cur.kind === 'text') {
      chain.push({ id: cur.id, label: '#text', start: cur.range.start, end: cur.range.end });
    } else if (cur.kind === 'comment') {
      chain.push({ id: cur.id, label: '<!-- -->', start: cur.range.start, end: cur.range.end });
    } else if (cur.kind === 'doctype') {
      chain.push({ id: cur.id, label: '<!DOCTYPE>', start: cur.range.start, end: cur.range.end });
    }
    cur = cur.parentId ? index.get(cur.parentId) || null : null;
  }
  chain.reverse();
  return truncateBreadcrumbs(chain, max);
}

/** 非 HTML AST 文件：从符号大纲树中反查包含 offset 的祖先链作为面包屑。 */
export function outlineBreadcrumbsAt(outline: readonly CodeSymbolItem[], offset: number, max = 8): BreadcrumbItem[] {
  const out: BreadcrumbItem[] = [];
  const stack: Array<{ item: CodeSymbolItem; depth: number }> = [];
  for (let i = outline.length - 1; i >= 0; i -= 1) stack.push({ item: outline[i], depth: 0 });
  while (stack.length > 0) {
    const { item, depth } = stack.pop()!;
    if (offset < item.start || offset > item.end) continue;
    out.push({
      id: item.selectionStart,
      label: item.detail ? `${item.name} ${item.detail}` : item.name,
      start: item.selectionStart,
      end: item.selectionEnd,
    });
    void depth;
    for (let i = item.children.length - 1; i >= 0; i -= 1) {
      stack.push({ item: item.children[i], depth: depth + 1 });
    }
  }
  return truncateBreadcrumbs(out, max);
}
