import type { AstRange, HtmlAstDocument, HtmlAstNode } from './types.ts';

export const HTML_VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr',
]);

/** 迭代遍历整棵树（绝不递归，避免超深 DOM 爆栈）。 */
export function walkNodes(root: HtmlAstNode, visit: (node: HtmlAstNode) => void): void {
  const stack: HtmlAstNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    visit(node);
    const children = node.children;
    for (let i = children.length - 1; i >= 0; i -= 1) stack.push(children[i]);
    const template = node.templateChildren;
    if (template) {
      for (let i = template.length - 1; i >= 0; i -= 1) stack.push(template[i]);
    }
  }
}

/** 重新分配稳定路径 ID 与 parentId，并重建扁平索引。 */
export function reindexAst(root: HtmlAstNode): Map<string, HtmlAstNode> {
  const index = new Map<string, HtmlAstNode>();
  const stack: Array<{ node: HtmlAstNode; id: string; parentId: string | null; depth: number }> = [
    { node: root, id: 'n0', parentId: null, depth: 0 },
  ];
  while (stack.length > 0) {
    const frame = stack.pop()!;
    frame.node.id = frame.id;
    frame.node.parentId = frame.parentId;
    frame.node.depth = frame.depth;
    index.set(frame.id, frame.node);
    const list = frame.node.templateChildren || frame.node.children;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      stack.push({ node: list[i], id: `${frame.id}.${i}`, parentId: frame.id, depth: frame.depth + 1 });
    }
  }
  return index;
}

export function makeRange(source: string, start: number, end: number): AstRange {
  let startLine = 1;
  let startCol = 1;
  let line = 1;
  let col = 1;
  const limit = Math.max(0, Math.min(end, source.length));
  for (let i = 0; i < limit; i += 1) {
    const ch = source[i];
    if (i === start) { startLine = line; startCol = col; }
    if (ch === '\n') { line += 1; col = 1; } else col += 1;
  }
  if (start >= limit) { startLine = line; startCol = col; }
  return { start, end: limit, startLine, startCol, endLine: line, endCol: col };
}

/** 把一次源码补丁之后的全部偏移量整体平移，避免 15MB 文档重新解析。 */
export function shiftRange(range: AstRange | undefined, patchStart: number, patchEnd: number, delta: number): AstRange | undefined {
  if (!range) return undefined;
  const shift = (offset: number): number => {
    if (offset <= patchStart) return offset;
    if (patchStart === patchEnd) return offset + delta;
    if (offset >= patchEnd) return offset + delta;
    return patchStart + Math.max(0, patchEnd - patchStart + delta);
  };
  return {
    ...range,
    start: shift(range.start),
    end: shift(range.end),
  };
}

export function shiftAstRanges(ast: HtmlAstDocument, patchStart: number, patchEnd: number, delta: number): void {
  const source = ast.source;
  const shift = (range: AstRange | undefined): AstRange | undefined => shiftRange(range, patchStart, patchEnd, delta);
  walkNodes(ast.root, (node) => {
    node.range = shift(node.range) || makeRange(source, 0, 0);
    node.startTag = shift(node.startTag);
    node.endTag = shift(node.endTag);
    for (const attr of node.attrs) attr.range = shift(attr.range);
  });
}

/** 用一次源码扫描重建所有区间的行列号，避免逐节点 O(n²) 统计换行。 */
/** 预建行首偏移表后，用二分查找构造区间（O(log lines)，避免逐节点 O(n²)）。 */
export function lineStartIndex(source: string): number[] {
  const starts: number[] = [0];
  for (let i = 0; i < source.length; i += 1) if (source[i] === '\n') starts.push(i + 1);
  return starts;
}

function locateInStarts(starts: number[], offset: number): [number, number] {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid; else hi = mid - 1;
  }
  return [lo + 1, offset - starts[lo] + 1];
}

export function makeRangeFromStarts(starts: number[], start: number, end: number): AstRange {
  const [startLine, startCol] = locateInStarts(starts, start);
  const [endLine, endCol] = locateInStarts(starts, end);
  return { start, end, startLine, startCol, endLine, endCol };
}

export function refreshAstLines(ast: HtmlAstDocument): void {
  const starts = lineStartIndex(ast.source);
  const fix = (range: AstRange | undefined): AstRange | undefined => {
    if (!range) return undefined;
    const [sl, sc] = locateInStarts(starts, range.start);
    const [el, ec] = locateInStarts(starts, range.end);
    range.startLine = sl; range.startCol = sc; range.endLine = el; range.endCol = ec;
    return range;
  };
  walkNodes(ast.root, (node) => {
    fix(node.range);
    fix(node.startTag);
    fix(node.endTag);
    for (const attr of node.attrs) fix(attr.range);
  });
}

export function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function escapeComment(text: string): string {
  return text.replace(/--/g, '-&#45;');
}

export function escapeAttrValue(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** 解析 DOM outerHTML 时常见的命名空间与自定义元素判断。 */
export function isHtmlNamespace(namespace?: string): boolean {
  return !namespace || namespace === 'http://www.w3.org/1999/xhtml';
}
