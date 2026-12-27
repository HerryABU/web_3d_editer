import type { AstNodeSpec, HtmlAstNode } from './types.ts';
import { escapeAttrValue, escapeComment, escapeText, HTML_VOID_TAGS } from './ids.ts';

const RAW_TEXT_TAGS = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'plaintext']);

export function serializeAttr(name: string, value: string): string {
  return ` ${name}="${escapeAttrValue(value)}"`;
}

export function serializeOpenTag(name: string, attrs: Array<{ name: string; value: string }>, selfClosing = false): string {
  const body = attrs.map((a) => serializeAttr(a.name, a.value)).join('');
  return `<${name}${body}${selfClosing ? ' />' : '>'}`;
}

export function serializeNodeSpec(spec: AstNodeSpec): string {
  if (spec.kind === 'comment') return `<!--${escapeComment(spec.text || '')}-->`;
  if (spec.kind === 'text') return escapeText(spec.text || '');
  const name = (spec.name || 'div').toLowerCase();
  const attrs = Object.entries(spec.attrs || {}).map(([name, value]) => ({ name, value }));
  if (HTML_VOID_TAGS.has(name)) return serializeOpenTag(name, attrs);
  const specs = spec.children || (spec.text ? [{ kind: 'text' as const, text: spec.text }] : []);
  const inner = specs.map(serializeNodeSpec).join('');
  return `${serializeOpenTag(name, attrs)}${inner}</${name}>`;
}

/** 迭代序列化可编辑 AST → 语义等价 HTML（无递归，适配超深 DOM）。 */
export function serializeHtmlAst(root: HtmlAstNode, source = ''): string {
  const out: string[] = [];
  type Frame = { node: HtmlAstNode; end: string; index: number; list: HtmlAstNode[] };
  const stack: Frame[] = [];

  const emitNode = (node: HtmlAstNode) => {
    if (node.kind === 'text') {
      out.push(escapeText(node.text));
      return;
    }
    if (node.kind === 'comment') {
      out.push(`<!--${escapeComment(node.text)}-->`);
      return;
    }
    if (node.kind === 'doctype') {
      if (node.range.end > node.range.start && source) {
        out.push(source.slice(node.range.start, node.range.end));
      } else {
        const dt = node.doctype;
        const pub = dt?.publicId ? ` PUBLIC "${dt.publicId}"` : '';
        const sys = dt?.systemId ? ` "${dt.systemId}"` : '';
        out.push(`<!DOCTYPE ${dt?.name || 'html'}${pub}${sys}>`);
      }
      return;
    }
    if (node.kind !== 'element') return;
    const list = node.templateChildren || node.children;
    out.push(serializeOpenTag(node.name, node.attrs, Boolean(node.selfClosing && list.length === 0)));
    if (node.voidElement || (node.selfClosing && list.length === 0)) return;
    if (RAW_TEXT_TAGS.has(node.name)) {
      const textChildren = node.children.filter((c) => c.kind === 'text');
      for (const c of textChildren) out.push(c.text);
      out.push(`</${node.name}>`);
      return;
    }
    stack.push({ node, end: `</${node.name}>`, index: 0, list });
  };

  emitNode(root);
  if (root.kind === 'document') {
    stack.push({ node: root, end: '', index: 0, list: root.children });
  }
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.index >= frame.list.length) {
      stack.pop();
      if (frame.node.kind === 'element') out.push(frame.end);
      continue;
    }
    emitNode(frame.list[frame.index++]);
  }
  return out.join('');
}
