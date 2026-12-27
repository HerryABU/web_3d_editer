import type { NativeHtmlAstIndex, NativeHtmlTagScan } from '../types.ts';

/** Rust htmlAstIndex 的纯 TS 兜底：简单标签扫描与 UTF-16 区间。 */
export function htmlAstIndexFallback(source: string): NativeHtmlAstIndex {
  const nodes: NativeHtmlAstIndex['nodes'] = [];
  const diagnostics: NativeHtmlAstIndex['diagnostics'] = [];
  const stack: string[] = [];
  const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
  let i = 0;
  let maxDepth = 0;
  while (i < source.length) {
    const lt = source.indexOf('<', i);
    if (lt < 0) break;
    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      i = end < 0 ? source.length : end + 3;
      continue;
    }
    if (source.startsWith('<!', lt) || source.startsWith('<?', lt)) {
      const end = source.indexOf('>', lt + 2);
      i = end < 0 ? source.length : end + 1;
      continue;
    }
    let j = lt + 1;
    const closing = source[j] === '/';
    if (closing) j += 1;
    const nameStart = j;
    while (j < source.length && /[A-Za-z0-9:_-]/.test(source[j])) j += 1;
    if (j === nameStart) { i = lt + 1; continue; }
    const name = source.slice(nameStart, j).toLowerCase();
    let quote = '';
    let end = -1;
    for (let k = j; k < source.length; k += 1) {
      const ch = source[k];
      if (quote) { if (ch === quote) quote = ''; }
      else if (ch === '"' || ch === '\'') quote = ch;
      else if (ch === '>') { end = k; break; }
    }
    if (end < 0) { diagnostics.push({ offset: lt, code: 'html-tag-unclosed' }); break; }
    const raw = source.slice(j, end);
    if (closing) {
      const pos = stack.lastIndexOf(name);
      if (pos >= 0) {
        const matched = nodes.slice().reverse().find((n) => n.name === name && n.endTagStart === 0);
        if (matched) {
          matched.endTagStart = lt;
          matched.endTagEnd = end + 1;
          matched.end = end + 1;
        }
        stack.length = pos;
      } else diagnostics.push({ offset: lt, code: 'html-extra-close-tag' });
    } else {
      const attrs: NativeHtmlAstIndex['nodes'][number]['attrs'] = [];
      for (const m of raw.matchAll(/([@:A-Za-z_][\w:@.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
        const start = j + (m.index ?? 0);
        attrs.push({ name: m[1].toLowerCase(), value: m[2] ?? m[3] ?? m[4] ?? '', start, end: start + m[0].length });
      }
      const selfClosing = /\/\s*$/.test(raw) || voidTags.has(name);
      const depth = stack.length;
      if (depth > maxDepth) maxDepth = depth;
      nodes.push({
        kind: 'element', name, start: lt, end: end + 1,
        startTagStart: lt, startTagEnd: end + 1, endTagStart: 0, endTagEnd: 0,
        depth, selfClosing, attrs,
      });
      if (!selfClosing) stack.push(name);
    }
    i = end + 1;
  }
  for (const open of stack) {
    diagnostics.push({ offset: 0, code: `html-unclosed:${open}` });
    const rec = nodes.slice().reverse().find((n) => n.name === open && n.endTagEnd === 0);
    if (rec) rec.end = source.length;
  }
  return { nodes, diagnostics, stats: { nodes: nodes.length, maxDepth, bytes: new TextEncoder().encode(source).length, truncated: false } };
}

/** C++ applySourcePatches 的纯 TS 兜底：降序应用并检查越界与重叠。 */
export function applySourcePatchesFallback(
  source: string,
  patches: Array<{ start: number; end: number; text: string }>,
): string {
  const ordered = [...patches].sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 0; i < ordered.length; i += 1) {
    const p = ordered[i];
    if (p.start < 0 || p.end > source.length || p.end < p.start) throw new Error('patch-offset-out-of-range');
    if (i > 0 && p.start < ordered[i - 1].end) throw new Error('overlapping-patches');
  }
  let out = source;
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const p = ordered[i];
    out = out.slice(0, p.start) + p.text + out.slice(p.end);
  }
  return out;
}

export function htmlTagScanFallback(source: string): NativeHtmlTagScan {
  const index = htmlAstIndexFallback(source);
  return {
    tags: index.nodes.length,
    attrs: index.nodes.reduce((sum, node) => sum + node.attrs.length, 0),
    maxDepth: index.stats.maxDepth,
    bytes: index.stats.bytes,
  };
}
