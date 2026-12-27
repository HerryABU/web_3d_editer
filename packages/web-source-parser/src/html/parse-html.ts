import type { HtmlDocument, HtmlTag } from '../types.ts';
import type { HtmlAstNode } from '../ast/types.ts';
import { parseHtmlAst } from '../ast/parse-html-ast.ts';

/** 容错解析标签属性：支持双引号 / 单引号 / 无引号 / 布尔属性 / 畸形引号。 */
export function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let i = 0;
  while (i < raw.length) {
    while (i < raw.length && /[\s/]/.test(raw[i])) i += 1;
    if (i >= raw.length) break;
    const nameStart = i;
    while (i < raw.length && !/[\s=/>]/.test(raw[i])) i += 1;
    const name = raw.slice(nameStart, i).toLowerCase();
    if (!name) { i += 1; continue; }
    while (i < raw.length && /\s/.test(raw[i])) i += 1;
    if (raw[i] !== '=') { attrs[name] = ''; continue; }
    i += 1;
    while (i < raw.length && /\s/.test(raw[i])) i += 1;
    const quote = raw[i] === '"' || raw[i] === "'" ? raw[i] : null;
    if (quote) i += 1;
    const valueStart = i;
    if (quote) {
      while (i < raw.length && raw[i] !== quote) i += 1;
      attrs[name] = raw.slice(valueStart, i).replace(/&amp;/g, '&').replace(/&quot;/g, '"');
      if (i < raw.length) i += 1;
    } else {
      while (i < raw.length && !/[\s>]/.test(raw[i])) i += 1;
      attrs[name] = raw.slice(valueStart, i).replace(/&amp;/g, '&');
    }
  }
  return attrs;
}

function descendantText(node: HtmlAstNode): string {
  const parts: string[] = [];
  const stack: HtmlAstNode[] = [...node.children].reverse();
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current.kind === 'text') parts.push(current.text);
    else for (let i = current.children.length - 1; i >= 0; i -= 1) stack.push(current.children[i]);
  }
  return parts.join('');
}

function toLegacyTag(node: HtmlAstNode, rootText = ''): HtmlTag {
  const attrs: Record<string, string> = {};
  for (const attr of node.attrs) attrs[attr.name] = attr.value;
  return {
    name: node.name,
    attrs,
    children: node.children.filter((c) => c.kind === 'element').map((c) => toLegacyTag(c)),
    text: node.kind === 'document' ? rootText : descendantText(node),
    selfClosing: Boolean(node.voidElement || node.selfClosing),
    start: node.startTag?.start ?? node.range.start,
    end: node.endTag?.end ?? node.range.end,
  };
}

/** WHATWG HTML5 AST 兼容视图：永不抛错，自动修复未闭合错位标签、支持 SVG/MathML/template。 */
export function parseHtml(source: string): HtmlDocument {
  const ast = parseHtmlAst(source);
  const tags: HtmlTag[] = [];
  const stack: HtmlAstNode[] = [...ast.root.children].reverse();
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.kind === 'element') tags.push(toLegacyTag(node));
    for (let i = node.children.length - 1; i >= 0; i -= 1) stack.push(node.children[i]);
  }
  const rootText = ast.root.children.filter((c) => c.kind === 'text').map((c) => c.text).join('');
  return {
    root: toLegacyTag(ast.root, rootText),
    tags,
    scripts: tags.filter((tag) => tag.name === 'script'),
    styles: tags.filter((tag) => tag.name === 'style'),
    links: tags.filter((tag) => tag.name === 'link'),
    steps: tags.filter((tag) => tag.attrs['data-spa-step'] !== undefined),
    diagnostics: ast.diagnostics.map((d) => `第 ${d.line} 行：${d.message}`),
  };
}

export function findTags(doc: HtmlDocument, name: string): HtmlTag[] {
  return doc.tags.filter((tag) => tag.name === name);
}

export function tagAttr(tag: HtmlTag, name: string): string | undefined {
  return tag.attrs[name];
}
