import { TOKEN_KIND } from './types.ts';

export interface AstEmitNodeDto {
  id: string;
  parentId: string | null;
  kind: string;
  name: string;
  text: string;
  raw?: string;
  attrs: Array<[string, string] | { name: string; value: string }>;
  flags: number;
}

export interface EmitHtmlOptions {
  indent?: string;
  minify?: boolean;
  preserveComments?: boolean;
  pretty?: boolean;
  maxIndentDepth?: number;
}

export interface AstCodeMapping {
  id: string;
  start: number;
  end: number;
}

export interface EmitHtmlAstResult {
  code: string;
  mappings: AstCodeMapping[];
  emittedNodes: number;
  bytes: number;
  utf16Length: number;
  engine: string;
}

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr',
]);
const RAW_TEXT_TAGS = new Set([
  'script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'plaintext',
]);

const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const escapeComment = (s: string) => s.replace(/--/g, '-&#45;');
const collapseWs = (s: string) => s.replace(/[ \t\r\n\f]+/g, ' ');

export interface AstSourceNodeLike {
  id: string;
  kind: string;
  name?: string;
  parentId?: string | null;
  text?: string;
  attrs?: Array<{ name: string; value: string }>;
  voidElement?: boolean;
  selfClosing?: boolean;
  children?: AstSourceNodeLike[];
  /** HTML <template> 的内容片段子节点（parse-html-ast 将其与常规 children 分开存放）。 */
  templateChildren?: AstSourceNodeLike[];
  doctype?: { name: string; publicId?: string; systemId?: string };
  range?: { start: number; end: number };
}

/** 迭代式把 AST 树扁平化为 C++ 发射器 DTO（先序排列，保证兄弟节点顺序稳定）。 */
export function buildAstEmitDto(root: AstSourceNodeLike, source = ''): string {
  const out: AstEmitNodeDto[] = [];
  type Item = { node: AstSourceNodeLike; parentId: string | null };
  const stack: Item[] = [{ node: root, parentId: root.parentId ?? null }];
  while (stack.length > 0) {
    const { node, parentId } = stack.pop()!;
    let raw = '';
    if (node.kind === 'doctype') {
      if (node.range && source && node.range.end > node.range.start) raw = source.slice(node.range.start, node.range.end);
      else {
        const dt = node.doctype;
        const pub = dt?.publicId ? ` PUBLIC "${dt.publicId}"` : '';
        const sys = dt?.systemId ? ` "${dt.systemId}"` : '';
        raw = `<!DOCTYPE ${dt?.name || 'html'}${pub}${sys}>`;
      }
    }
    let flags = 0;
    if (node.voidElement) flags |= 1;
    if (node.selfClosing) flags |= 2;
    out.push({
      id: node.id,
      parentId,
      kind: node.kind,
      name: node.name || '',
      text: node.text || '',
      raw: raw || undefined,
      attrs: (node.attrs || []).map((a) => [a.name, a.value] as [string, string]),
      flags,
    });
    // <template> 子内容存于 templateChildren，发射时必须作为其子节点写入 DTO，否则重发射后模板内容整块丢失
    const kids = node.templateChildren || node.children || [];
    for (let i = kids.length - 1; i >= 0; i -= 1) stack.push({ node: kids[i], parentId: node.id });
  }
  return JSON.stringify(out);
}

/** C++ emitHtmlAst 的纯 TS 等价回退：相同的格式化规则与节点映射区间。 */
export function emitHtmlAstFallback(dtoJson: string, optionsJson: string): EmitHtmlAstResult {
  const nodes = JSON.parse(dtoJson) as AstEmitNodeDto[];
  const opt: EmitHtmlOptions = JSON.parse(optionsJson || '{}');
  const minify = opt.minify === true;
  const pretty = !minify && opt.pretty !== false;
  const preserveComments = opt.preserveComments ?? !minify;
  const indent = opt.indent ?? '  ';
  const maxIndent = opt.maxIndentDepth ?? 64;

  const byId = new Map<string, number>();
  nodes.forEach((n, i) => byId.set(n.id, i));
  let rootIdx = nodes.findIndex((n) => n.kind === 'document');
  if (rootIdx < 0) rootIdx = 0;
  const children: number[][] = nodes.map(() => []);
  nodes.forEach((n, i) => {
    if (i === rootIdx) return;
    let p = n.parentId ? byId.get(n.parentId) : undefined;
    if (p === undefined || p === i) p = rootIdx;
    children[p].push(i);
  });

  let code = '';
  let u16 = 0;
  let lineStart = true;
  const append = (s: string) => {
    if (!s) return;
    code += s;
    u16 += s.length;
    lineStart = s.endsWith('\n');
  };
  const mappings: AstCodeMapping[] = [];
  const writeIndent = (depth: number) => {
    if (!pretty) return;
    if (!lineStart) append('\n');
    for (let k = 0, d = Math.min(depth, maxIndent); k < d; k += 1) append(indent);
  };

  type Frame = {
    idx: number; childPos: number; depth: number; entered: boolean;
    mapStart: number; inlineChildren: boolean; structural: boolean; parentInline: boolean; inPre: boolean;
  };
  const stack: Frame[] = [{ idx: rootIdx, childPos: 0, depth: 0, entered: false, mapStart: 0, inlineChildren: false, structural: false, parentInline: false, inPre: false }];

  while (stack.length > 0) {
    const f = stack[stack.length - 1];
    const node = nodes[f.idx];
    const kids = children[f.idx] || [];
    if (!f.entered) {
      f.entered = true;
      if (node.kind === 'document') {
        f.structural = kids.length > 0;
        f.inlineChildren = false;
        continue;
      }
      if (node.kind === 'comment' && !preserveComments) { stack.pop(); continue; }
      f.mapStart = u16;
      if (node.kind === 'doctype') {
        if (!f.parentInline) writeIndent(f.depth);
        append(node.raw || node.text || '<!DOCTYPE html>');
        if (u16 > f.mapStart) mappings.push({ id: node.id, start: f.mapStart, end: u16 });
        stack.pop();
        continue;
      }
      if (node.kind === 'text') {
        append(escapeText(minify && !f.inPre ? collapseWs(node.text || '') : (node.text || '')));
        if (u16 > f.mapStart) mappings.push({ id: node.id, start: f.mapStart, end: u16 });
        stack.pop();
        continue;
      }
      if (node.kind === 'comment') {
        if (!f.parentInline) writeIndent(f.depth);
        append(`<!--${escapeComment(node.text || '')}-->`);
        if (u16 > f.mapStart) mappings.push({ id: node.id, start: f.mapStart, end: u16 });
        stack.pop();
        continue;
      }
      if (!f.parentInline) writeIndent(f.depth);
      const tag = node.name || 'div';
      const lower = tag.toLowerCase();
      const isVoid = Boolean(node.flags & 1) || VOID_TAGS.has(lower);
      const attrs = (node.attrs || []).map((a) => Array.isArray(a) ? a : [a.name, a.value] as [string, string]);
      let open = `<${tag}${attrs.map(([n, v]) => ` ${n}="${escapeAttr(v)}"`).join('')}`;
      const selfClose = Boolean(node.flags & 2) && kids.length === 0 && !isVoid;
      open += selfClose ? ' />' : '>';
      append(open);
      if (isVoid || selfClose) {
        if (u16 > f.mapStart) mappings.push({ id: node.id, start: f.mapStart, end: u16 });
        stack.pop();
        continue;
      }
      if (RAW_TEXT_TAGS.has(lower)) {
        for (const ci of kids) if (nodes[ci].kind === 'text') append(nodes[ci].text || '');
        append(`</${tag}>`);
        if (u16 > f.mapStart) mappings.push({ id: node.id, start: f.mapStart, end: u16 });
        stack.pop();
        continue;
      }
      let hasText = false, hasOther = false;
      for (const ci of kids) {
        if (nodes[ci].kind === 'text') { if (!minify || nodes[ci].text) hasText = true; }
        else hasOther = true;
      }
      f.structural = hasOther;
      f.inlineChildren = hasText;
      continue;
    }

    if (node.kind === 'document') {
      if (f.childPos < kids.length) {
        const ci = kids[f.childPos++];
        stack.push({ idx: ci, childPos: 0, depth: 0, entered: false, mapStart: 0, inlineChildren: false, structural: false, parentInline: f.inlineChildren, inPre: f.inPre });
        continue;
      }
      if (pretty && !lineStart) append('\n');
      stack.pop();
      continue;
    }
    if (f.childPos < kids.length) {
      const ci = kids[f.childPos++];
      const lname = (node.name || '').toLowerCase();
      stack.push({ idx: ci, childPos: 0, depth: f.depth + 1, entered: false, mapStart: 0, inlineChildren: false, structural: false, parentInline: f.inlineChildren, inPre: f.inPre || lname === 'pre' || lname === 'textarea' });
      continue;
    }
    if (f.structural && !f.inlineChildren && pretty) writeIndent(f.depth);
    append(`</${node.name || 'div'}>`);
    if (u16 > f.mapStart) mappings.push({ id: node.id, start: f.mapStart, end: u16 });
    stack.pop();
  }

  return {
    code,
    mappings,
    emittedNodes: mappings.length,
    bytes: new TextEncoder().encode(code).length,
    utf16Length: code.length,
    engine: 'ts-fallback',
  };
}

/** C++ emitTokens 的纯 TS 等价回退：mode 0 压缩去注释、1 压缩留注释、2 保留原间距重排。 */
export function emitTokensFallback(source: string, tokens: Uint32Array, mode: number): string {
  let out = '';
  let prevEnd = -1, prevLast = '', prevKind = -1;
  let hasPrev = false;
  const isIdent = (ch: string) => /[\w$ -￿]/.test(ch);
  for (let i = 0; i + 3 < tokens.length; i += 4) {
    const su = tokens[i], eu = tokens[i + 1], kind = tokens[i + 2] & 0xffff;
    if (eu <= su) continue;
    if (mode === 0 && kind === TOKEN_KIND.COMMENT) continue;
    const piece = source.slice(su, eu);
    const first = piece[0], last = piece[piece.length - 1];
    if (hasPrev) {
      const gap = source.slice(prevEnd, su);
      const gapNl = gap.includes('\n');
      const gapSpace = /\s/.test(gap);
      let space = false;
      let outCh = ' ';
      if (mode === 2) {
        space = gapSpace;
        if (gapNl) outCh = '\n';
        if (isIdent(prevLast) && isIdent(first)) space = true;
        if ((prevLast === '+' && first === '+') || (prevLast === '-' && first === '-')) space = true;
      } else if (gapNl) {
        space = true;
        outCh = '\n';
      } else if (isIdent(prevLast) && isIdent(first)) {
        space = true;
      } else if ((prevLast === '+' && first === '+') || (prevLast === '-' && first === '-')) {
        space = true;
      } else if (prevLast === '/' && (first === '/' || first === '*')) {
        space = true;
      } else if (prevKind === TOKEN_KIND.NUMBER && first === '.') {
        space = true;
      }
      if (space) out += outCh;
    }
    out += piece;
    hasPrev = true;
    prevEnd = eu;
    prevLast = last;
    prevKind = kind;
  }
  return out;
}
