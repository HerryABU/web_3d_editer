import type {
  AstNodeSpec, AstRange, HtmlAstDocument, HtmlAstEdit, HtmlAstEditResult, HtmlAstNode,
} from './types.ts';
import { escapeText, HTML_VOID_TAGS, reindexAst, refreshAstLines, shiftAstRanges } from './ids.ts';
import { parseHtmlAst } from './parse-html-ast.ts';
import { serializeHtmlAst, serializeNodeSpec, serializeOpenTag } from './serialize-html-ast.ts';

interface Patch { start: number; end: number; text: string }

function applyPatches(source: string, patches: Patch[]): string {
  const ordered = [...patches].sort((a, b) => a.start - b.start);
  let result = source;
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const p = ordered[i];
    result = result.slice(0, p.start) + p.text + result.slice(p.end);
  }
  return result;
}

/** 原偏移 translate 到应用补丁后的偏移，用于同步更新属性区间。 */
function translateOffset(offset: number, patches: Patch[]): number {
  let delta = 0;
  for (const p of patches) {
    if (offset <= p.start) break;
    const d = p.text.length - (p.end - p.start);
    if (offset >= p.end) delta += d;
    else return p.start + p.text.length;
  }
  return offset + delta;
}

function childrenList(node: HtmlAstNode): HtmlAstNode[] {
  return node.templateChildren || node.children;
}

function parentList(ast: HtmlAstDocument, node: HtmlAstNode): HtmlAstNode[] | null {
  if (!node.parentId) return null;
  const parent = ast.index.get(node.parentId);
  return parent ? childrenList(parent) : null;
}

function requireNode(ast: HtmlAstDocument, id: string): HtmlAstNode {
  const node = ast.index.get(id);
  if (!node) throw new Error(`AST 节点不存在：${id}`);
  return node;
}

function requireEditableRange(node: HtmlAstNode): void {
  if (node.kind === 'element' && !node.startTag) {
    throw new Error(`节点 <${node.name}> 由 HTML 解析器推断补全，源码中没有对应标签，无法直接定位编辑`);
  }
  if (node.range.end <= node.range.start) throw new Error('节点没有可用的源码区间');
}

function commitSurgical(
  ast: HtmlAstDocument,
  patches: Patch[],
  semantic: (doc: HtmlAstDocument, translate: (offset: number) => number) => void,
  description: string,
): HtmlAstEditResult {
  const ordered = [...patches].sort((a, b) => a.start - b.start);
  let cumulative = 0;
  for (const p of ordered) {
    const start = p.start + cumulative;
    const end = p.end + cumulative;
    const delta = p.text.length - (p.end - p.start);
    shiftAstRanges(ast, start, end, delta);
    cumulative += delta;
  }
  const newSource = applyPatches(ast.source, ordered);
  semantic(ast, (offset) => translateOffset(offset, ordered));
  ast.source = newSource;
  ast.index = reindexAst(ast.root);
  ast.stats.bytes = newSource.length;
  refreshAstLines(ast);
  return { ast, patches: ordered, strategy: 'surgical', description };
}

/** 大范围重排（移动节点）后直接重解析，保证所有节点的源码区间绝对准确。 */
function commitReparse(ast: HtmlAstDocument, patches: Patch[], description: string): HtmlAstEditResult {
  const ordered = [...patches].sort((a, b) => a.start - b.start);
  const source = applyPatches(ast.source, ordered);
  return {
    ast: parseHtmlAst(source, { fragment: ast.mode === 'fragment' }),
    patches: ordered,
    strategy: 'surgical',
    description,
  };
}

function commitReserialize(ast: HtmlAstDocument, semantic: () => void, description: string): HtmlAstEditResult {
  semantic();
  const source = serializeHtmlAst(ast.root, ast.source);
  const rebuilt = parseHtmlAst(source, { fragment: ast.mode === 'fragment' });
  return {
    ast: rebuilt,
    patches: [{ start: 0, end: ast.source.length, text: source }],
    strategy: 'reserialize',
    description,
  };
}

/** 把新插入节点的实时 AST 区间映射到补丁后的整篇源码，使其可继续被精确编辑。 */
function hydrateRanges(target: HtmlAstNode, html: string, at: number, translate: (offset: number) => number): void {
  const base = translate(at);
  const parsed = parseHtmlAst(html, { fragment: true });
  const sourceNode = parsed.root.children[0];
  if (!sourceNode) return;
  const shift = (r: AstRange): AstRange => ({ ...r, start: r.start + base, end: r.end + base });
  const pairs: Array<[HtmlAstNode, HtmlAstNode]> = [[target, sourceNode]];
  while (pairs.length > 0) {
    const [mine, theirs] = pairs.pop()!;
    mine.range = shift(theirs.range);
    mine.startTag = theirs.startTag ? shift(theirs.startTag) : undefined;
    mine.endTag = theirs.endTag ? shift(theirs.endTag) : undefined;
    mine.synthetic = false;
    for (let i = 0; i < mine.attrs.length; i += 1) {
      const srcAttr = theirs.attrs[i];
      if (srcAttr) mine.attrs[i].range = srcAttr.range ? shift(srcAttr.range) : undefined;
    }
    for (let i = mine.children.length - 1; i >= 0; i -= 1) {
      if (theirs.children[i]) pairs.push([mine.children[i], theirs.children[i]]);
    }
  }
}

const VALID_TAG = /^[A-Za-z][A-Za-z0-9:_-]*$/;

function assertTagName(name: string): string {
  const clean = name.trim().toLowerCase();
  if (!VALID_TAG.test(clean)) throw new Error(`非法标签名：${name}`);
  return clean;
}

function insertionOffsetFor(child: HtmlAstNode): number {
  return child.startTag?.start ?? child.range.start;
}

function insertionOffsetAfter(node: HtmlAstNode): number {
  return node.endTag?.end ?? node.range.end;
}

function makeNodeFromSpec(spec: AstNodeSpec): HtmlAstNode {
  const kind = spec.kind || 'element';
  const node: HtmlAstNode = {
    id: '',
    kind,
    name: kind === 'element' ? assertTagName(spec.name || 'div') : kind === 'comment' ? '#comment' : '#text',
    attrs: Object.entries(spec.attrs || {}).map(([name, value]) => ({ name, value })),
    text: spec.text || '',
    children: [],
    parentId: null,
    depth: 0,
    range: { start: 0, end: 0, startLine: 1, startCol: 1, endLine: 1, endCol: 1 },
  };
  if (kind === 'element' && spec.children) {
    node.children = spec.children.map(makeNodeFromSpec);
  }
  return node;
}

/** 对可编辑 AST 施加单步编辑：优先使用源码精确补丁（保留第三方 HTML 原有格式），必要时回退全量序列化。 */
export function applyHtmlAstEdit(ast: HtmlAstDocument, edit: HtmlAstEdit): HtmlAstEditResult {
  switch (edit.type) {
    case 'set-attr': {
      const node = requireNode(ast, edit.id);
      if (node.kind !== 'element') throw new Error('只有元素节点可以设置属性');
      const name = edit.name.trim().toLowerCase();
      if (!VALID_TAG.test(name)) throw new Error(`非法属性名：${edit.name}`);
      const existing = node.attrs.find((a) => a.name === name);
      const replacement = `${name}="${edit.value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`;
      if (existing?.range) {
        const patch: Patch = { start: existing.range.start, end: existing.range.end, text: replacement };
        return commitSurgical(ast, [patch], (doc, translate) => {
          const n = requireNode(doc, edit.id);
          const attr = n.attrs.find((a) => a.name === name);
          if (attr) {
            attr.value = edit.value;
            attr.range = {
              ...doc.root.range,
              start: translate(patch.start),
              end: translate(patch.start + replacement.length),
            };
          }
        }, `设置 ${node.name} 的 ${name} 属性`);
      }
      const tag = node.startTag;
      if (!tag) throw new Error(`<${node.name}> 缺少开始标签，无法插入属性`);
      const at = tag.end - (node.selfClosing ? 2 : 1);
      const patch: Patch = { start: at, end: at, text: ` ${replacement}` };
      return commitSurgical(ast, [patch], (doc) => {
        const n = requireNode(doc, edit.id);
        const found = n.attrs.find((a) => a.name === name);
        if (found) found.value = edit.value;
        else n.attrs.push({ name, value: edit.value });
      }, `为 ${node.name} 添加 ${name} 属性`);
    }
    case 'remove-attr': {
      const node = requireNode(ast, edit.id);
      if (node.kind !== 'element') throw new Error('只有元素节点可以删除属性');
      const name = edit.name.trim().toLowerCase();
      const attr = node.attrs.find((a) => a.name === name);
      if (!attr) return { ast, patches: [], strategy: 'surgical', description: `属性 ${name} 不存在` };
      if (!attr.range) {
        return commitReserialize(ast, () => {
          requireNode(ast, edit.id).attrs = node.attrs.filter((a) => a.name !== name);
        }, `删除 ${node.name} 的 ${name} 属性`);
      }
      let start = attr.range.start;
      while (start > 0 && /\s/.test(ast.source[start - 1])) start -= 1;
      const patch: Patch = { start, end: attr.range.end, text: '' };
      return commitSurgical(ast, [patch], (doc) => {
        requireNode(doc, edit.id).attrs = requireNode(doc, edit.id).attrs.filter((a) => a.name !== name);
      }, `删除 ${node.name} 的 ${name} 属性`);
    }
    case 'rename-tag': {
      const node = requireNode(ast, edit.id);
      if (node.kind !== 'element') throw new Error('只有元素节点可以重命名标签');
      if (node.synthetic) throw new Error('推断补全的节点不能重命名标签');
      const name = assertTagName(edit.name);
      const patches: Patch[] = [];
      if (node.startTag) {
        patches.push({ start: node.startTag.start + 1, end: node.startTag.start + 1 + node.name.length, text: name });
      }
      if (node.endTag) {
        patches.push({ start: node.endTag.start + 2, end: node.endTag.start + 2 + node.name.length, text: name });
      }
      if (patches.length === 0) throw new Error('节点缺少可编辑标签');
      return commitSurgical(ast, patches, (doc) => {
        requireNode(doc, edit.id).name = name;
      }, `重命名 <${node.name}> 为 <${name}>`);
    }
    case 'set-text': {
      const node = requireNode(ast, edit.id);
      if (node.kind === 'comment') {
        requireEditableRange(node);
        const replacement = `<!--${edit.text.replace(/--/g, '-&#45;')}-->`;
        const patch: Patch = { start: node.range.start, end: node.range.end, text: replacement };
        return commitSurgical(ast, [patch], (doc) => { requireNode(doc, edit.id).text = edit.text; }, '编辑注释内容');
      }
      if (node.kind === 'text') {
        requireEditableRange(node);
        const replacement = escapeText(edit.text);
        const patch: Patch = { start: node.range.start, end: node.range.end, text: replacement };
        return commitSurgical(ast, [patch], (doc) => { requireNode(doc, edit.id).text = edit.text; }, '编辑文本内容');
      }
      if (node.kind !== 'element') throw new Error('该节点不支持文本编辑');
      if (node.voidElement || !node.startTag) throw new Error(`<${node.name}> 不能设置内部文本`);
      const from = node.startTag.end;
      const to = node.endTag ? node.endTag.start : node.range.end;
      const replacement = /^(script|style|textarea|title|xmp|iframe|noembed|noframes)$/i.test(node.name)
        ? edit.text
        : escapeText(edit.text);
      const patch: Patch = { start: from, end: to, text: replacement };
      return commitSurgical(ast, [patch], (doc, translate) => {
        const n = requireNode(doc, edit.id);
        n.children = [];
        n.templateChildren = undefined;
        if (replacement) {
          const child = makeNodeFromSpec({ kind: 'text', text: edit.text });
          child.range = { ...doc.root.range, start: translate(from), end: translate(from + replacement.length) };
          n.children.push(child);
        }
      }, `设置 <${node.name}> 的文本`);
    }
    case 'append-child': {
      const parent = requireNode(ast, edit.parentId);
      if (parent.kind !== 'element' && parent.kind !== 'document') throw new Error('只能在元素或文档中追加子节点');
      if (parent.kind === 'element' && parent.voidElement) throw new Error(`<${parent.name}> 是空元素，不能追加子节点`);
      const html = serializeNodeSpec(edit.node);
      const at = parent.kind === 'element' ? (parent.endTag?.start ?? parent.range.end) : parent.range.end;
      const patch: Patch = { start: at, end: at, text: html };
      return commitSurgical(ast, [patch], (doc, translate) => {
        const p = requireNode(doc, edit.parentId);
        const list = childrenList(p);
        const added = makeNodeFromSpec(edit.node);
        list.push(added);
        hydrateRanges(added, html, at, translate);
      }, `向 <${parent.name}> 追加节点`);
    }
    case 'insert-before':
    case 'insert-after': {
      const sibling = requireNode(ast, edit.siblingId);
      const list = parentList(ast, sibling);
      if (!list) throw new Error('目标节点没有父节点');
      const html = serializeNodeSpec(edit.node);
      const at = edit.type === 'insert-before' ? insertionOffsetFor(sibling) : insertionOffsetAfter(sibling);
      const patch: Patch = { start: at, end: at, text: html };
      return commitSurgical(ast, [patch], (doc, translate) => {
        const s = requireNode(doc, edit.siblingId);
        const target = parentList(doc, s)!;
        const idx = target.indexOf(s);
        const atIndex = edit.type === 'insert-before' ? idx : idx + 1;
        const added = makeNodeFromSpec(edit.node);
        target.splice(atIndex, 0, added);
        hydrateRanges(added, html, at, translate);
      }, `${edit.type === 'insert-before' ? '在' : '在'} <${sibling.name}> ${edit.type === 'insert-before' ? '前' : '后'}插入节点`);
    }
    case 'remove-node': {
      const node = requireNode(ast, edit.id);
      if (node.kind === 'document') throw new Error('不能移除文档根节点');
      requireEditableRange(node);
      const patch: Patch = { start: node.range.start, end: node.range.end, text: '' };
      return commitSurgical(ast, [patch], (doc) => {
        const n = requireNode(doc, edit.id);
        const list = parentList(doc, n);
        if (list) {
          const idx = list.indexOf(n);
          if (idx >= 0) list.splice(idx, 1);
        }
      }, `移除 <${node.name}>`);
    }
    case 'duplicate-node': {
      const node = requireNode(ast, edit.id);
      if (node.kind === 'document') throw new Error('不能复制文档根节点');
      requireEditableRange(node);
      const html = serializeHtmlAst(node, ast.source);
      const at = insertionOffsetAfter(node);
      const patch: Patch = { start: at, end: at, text: html };
      return commitSurgical(ast, [patch], (doc, translate) => {
        const n = requireNode(doc, edit.id);
        const list = parentList(doc, n);
        if (list) {
          const clone = structuredCloneNode(n);
          list.splice(list.indexOf(n) + 1, 0, clone);
          hydrateRanges(clone, html, at, translate);
        }
      }, `复制 <${node.name}>`);
    }
    case 'move-node': {
      const node = requireNode(ast, edit.id);
      const target = requireNode(ast, edit.targetParentId);
      if (node.kind === 'document') throw new Error('不能移动文档根节点');
      if (node.id === target.id || isAncestor(ast, node.id, target.id)) throw new Error('不能把节点移动到自身或其子节点内');
      if (target.kind !== 'element' && target.kind !== 'document') throw new Error('目标不是可容纳子节点的容器');
      if (target.kind === 'element' && target.voidElement) throw new Error(`<${target.name}> 不能容纳子节点`);
      requireEditableRange(node);
      const fragment = ast.source.slice(node.range.start, node.range.end);
      const before = edit.beforeId ? requireNode(ast, edit.beforeId) : null;
      let insertAt = target.kind === 'element'
        ? (target.endTag?.start ?? target.range.end)
        : target.range.end;
      if (before) insertAt = insertionOffsetFor(before);
      if (insertAt > node.range.start && insertAt < node.range.end) throw new Error('插入点位于被移动节点内部');
      if (insertAt === node.range.start || insertAt === node.range.end) {
        return { ast, patches: [], strategy: 'surgical', description: '节点已在该位置' };
      }
      const patch: Patch = insertAt > node.range.end
        ? { start: node.range.start, end: insertAt, text: ast.source.slice(node.range.end, insertAt) + fragment }
        : { start: insertAt, end: node.range.end, text: fragment + ast.source.slice(insertAt, node.range.start) };
      return commitReparse(ast, [patch], `移动 <${node.name}>`);
    }
    case 'wrap-node': {
      const node = requireNode(ast, edit.id);
      if (node.kind === 'document') throw new Error('不能包裹文档根节点');
      requireEditableRange(node);
      const tag = assertTagName(edit.tag);
      if (HTML_VOID_TAGS.has(tag)) throw new Error(`<${tag}> 是空元素，不能作为包裹层`);
      const open = serializeOpenTag(tag, []);
      const close = `</${tag}>`;
      const patches: Patch[] = [
        { start: node.range.start, end: node.range.start, text: open },
        { start: node.range.end, end: node.range.end, text: close },
      ];
      return commitSurgical(ast, patches, (doc) => {
        const n = requireNode(doc, edit.id);
        const list = parentList(doc, n);
        if (!list) return;
        const wrapper: HtmlAstNode = {
          id: '', kind: 'element', name: tag, attrs: [], text: '', children: [n],
          parentId: n.parentId, depth: n.depth, range: n.range,
          startTag: n.startTag, endTag: n.endTag,
        };
        const idx = list.indexOf(n);
        if (idx >= 0) list[idx] = wrapper;
      }, `用 <${tag}> 包裹 <${node.name}>`);
    }
  }
}

function structuredCloneNode(node: HtmlAstNode): HtmlAstNode {
  return {
    ...node,
    attrs: node.attrs.map((a) => ({ ...a, range: undefined })),
    children: node.children.map(structuredCloneNode),
    templateChildren: node.templateChildren?.map(structuredCloneNode),
    range: { ...node.range, start: 0, end: 0 },
    startTag: undefined,
    endTag: undefined,
    synthetic: false,
  };
}

function isAncestor(ast: HtmlAstDocument, ancestorId: string, candidateId: string): boolean {
  let cursor: string | null = candidateId;
  while (cursor) {
    if (cursor === ancestorId) return true;
    cursor = ast.index.get(cursor)?.parentId ?? null;
  }
  return false;
}

/** 批量应用多步编辑，任意一步失败时整体不落盘（输入 AST 不变）。 */
export function applyHtmlAstEdits(ast: HtmlAstDocument, edits: HtmlAstEdit[]): HtmlAstEditResult {
  let current = parseHtmlAst(ast.source, { fragment: ast.mode === 'fragment' });
  let description = '';
  for (const edit of edits) {
    const res = applyHtmlAstEdit(current, edit);
    current = res.ast;
    description = res.description;
  }
  return { ast: current, patches: [], strategy: 'surgical', description };
}
