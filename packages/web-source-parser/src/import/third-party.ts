import type {
  CssAstDocument, HtmlAstDocument, JsAstDocument, ThirdPartyHtmlAsset, ThirdPartyHtmlImport,
} from '../ast/types.ts';
import { parseHtmlAst } from '../ast/parse-html-ast.ts';
import { parseCssAst } from '../ast/parse-css-ast.ts';
import { parseJsAst } from '../ast/parse-js-ast.ts';
import { walkNodes } from '../ast/ids.ts';

export interface ImportThirdPartyOptions {
  entryPath?: string;
  /** 当作 DOM 片段（outerHTML / innerHTML）解析。 */
  fragment?: boolean;
  /** 抽取到画布的可编辑块上限，防止超大 DOM 拖垮编辑器。 */
  maxBlocks?: number;
}

const BLOCK_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'button', 'a', 'label', 'input', 'select',
  'textarea', 'img', 'svg', 'canvas', 'video', 'audio', 'table', 'ul', 'ol', 'dl',
  'form', 'section', 'article', 'header', 'footer', 'nav', 'aside', 'main', 'div',
  'dialog', 'details', 'summary', 'blockquote', 'pre', 'code', 'iframe',
]);
const SKIP_PARENTS = new Set(['head', 'script', 'style', 'template', 'svg', 'math', 'noscript']);

function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function dirOf(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx < 0 ? '' : path.slice(0, idx + 1);
}

function resolveRef(basePath: string, ref: string): string {
  if (/^(https?:|data:|blob:|mailto:|\/\/)/i.test(ref)) return '';
  const clean = ref.split(/[?#]/)[0];
  if (!clean) return '';
  if (clean.startsWith('/')) return normalizePath(clean.slice(1));
  return normalizePath(dirOf(basePath) + clean);
}

function descendantText(ast: HtmlAstDocument, id: string, limit = 240): string {
  const start = ast.index.get(id);
  if (!start) return '';
  const parts: string[] = [];
  let length = 0;
  const stack: string[] = [id];
  let visited = 0;
  while (stack.length > 0 && visited < 5000 && length < limit) {
    const cur = ast.index.get(stack.pop()!);
    if (!cur) continue;
    visited += 1;
    if (cur.kind === 'text') {
      const value = cur.text.replace(/\s+/g, ' ').trim();
      if (value) { parts.push(value); length += value.length; }
      continue;
    }
    for (let i = cur.children.length - 1; i >= 0; i -= 1) stack.push(cur.children[i].id);
  }
  return parts.join(' ').slice(0, limit);
}

function hasVueDirective(attrs: Array<{ name: string }>): boolean {
  return attrs.some((a) => a.name.startsWith('v-') || a.name.startsWith('@') || a.name.startsWith(':') || a.name.startsWith('x-'));
}

/** 把任意第三方 HTML（完整页面 / DOM outerHTML / 目录集合）AST 化并抽取可编辑块。 */
export function importThirdPartyHtml(
  input: ThirdPartyHtmlAsset | ThirdPartyHtmlAsset[],
  options: ImportThirdPartyOptions = {},
): ThirdPartyHtmlImport {
  const started = performance.now();
  const assets = (Array.isArray(input) ? input : [input])
    .map((file) => ({ path: normalizePath(file.path), content: file.content }));
  const entry = options.entryPath
    ? assets.find((file) => normalizePath(options.entryPath!) === file.path)
    : assets.find((file) => /\/index\.html$/i.test(file.path) || /^index\.html$/i.test(file.path))
    || assets.find((file) => /\.html?$/i.test(file.path));
  if (!entry) throw new Error('未找到可导入的 HTML 入口文件');
  const fragment = options.fragment ?? !/<\s*(!doctype|html\b)/i.test(entry.content);
  const html = parseHtmlAst(entry.content, { fragment });
  const assetMap = new Map(assets.map((file) => [file.path, file]));

  const inlineCss: string[] = [];
  const inlineJs: string[] = [];
  const externalCssRefs = new Set<string>();
  const externalJsRefs = new Set<string>();
  const editableBlocks: ThirdPartyHtmlImport['editableBlocks'] = [];
  const maxBlocks = options.maxBlocks ?? 240;
  let title = '';
  let truncatedBlocks = false;

  walkNodes(html.root, (node) => {
    if (node.kind !== 'element') return;
    const tag = node.name;
    if (tag === 'style') inlineCss.push(node.children.filter((c) => c.kind === 'text').map((c) => c.text).join('\n'));
    if (tag === 'script') {
      const src = node.attrs.find((a) => a.name === 'src')?.value;
      if (src) { const p = resolveRef(entry.path, src); if (p) externalJsRefs.add(p); }
      else inlineJs.push(node.children.filter((c) => c.kind === 'text').map((c) => c.text).join('\n'));
    }
    if (tag === 'link') {
      const rel = (node.attrs.find((a) => a.name === 'rel')?.value || '').toLowerCase();
      const href = node.attrs.find((a) => a.name === 'href')?.value;
      if (rel.includes('stylesheet') && href) { const p = resolveRef(entry.path, href); if (p) externalCssRefs.add(p); }
    }
    if (tag === 'title' && !title) {
      const t = node.children.filter((c) => c.kind === 'text').map((c) => c.text).join('').trim();
      if (t) title = t;
    }
    if (editableBlocks.length >= maxBlocks) { truncatedBlocks = true; return; }
    if (SKIP_PARENTS.has(tag) || !BLOCK_TAGS.has(tag)) return;
    let cursor = node.parentId;
    while (cursor) {
      const parent = html.index.get(cursor);
      if (parent && SKIP_PARENTS.has(parent.name)) return;
      cursor = parent?.parentId ?? null;
    }
    const attrs: Record<string, string> = {};
    for (const a of node.attrs) attrs[a.name] = a.value;
    const text = descendantText(html, node.id);
    const isContainerWithText = ['div', 'section', 'article', 'main', 'aside', 'header', 'footer', 'nav'].includes(tag);
    if (isContainerWithText && !text && !hasVueDirective(node.attrs) && !attrs.id && !attrs.class) return;
    editableBlocks.push({ tag, text, attrs, astId: node.id, range: node.range });
  });

  const cssSources: string[] = [...inlineCss];
  for (const ref of externalCssRefs) {
    const file = assetMap.get(ref);
    if (file) cssSources.push(file.content);
  }
  for (const file of assets) {
    if (/\.css$/i.test(file.path) && !externalCssRefs.has(file.path)) cssSources.push(file.content);
  }
  const jsSources: string[] = [...inlineJs];
  for (const ref of externalJsRefs) {
    const file = assetMap.get(ref);
    if (file && !/\bvendor\/|\.min\.js$/i.test(file.path)) jsSources.push(file.content);
  }
  for (const file of assets) {
    if (/\.(js|mjs)$/i.test(file.path) && !/\.min\.js$|\/vendor\/|\/dist\//i.test(file.path) && !externalJsRefs.has(file.path)) {
      jsSources.push(file.content);
    }
  }
  const css: CssAstDocument = parseCssAst(cssSources.join('\n/* --- */\n'));
  const js: JsAstDocument = parseJsAst(jsSources.join('\n// ---\n'));
  const diagnostics = html.diagnostics.length + css.diagnostics.length + js.diagnostics.length;
  return {
    ast: html,
    css,
    js,
    files: assets,
    entryPath: entry.path,
    title: title || entry.path.split('/').pop() || '第三方页面',
    editableBlocks,
    stats: {
      htmlNodes: html.stats.nodes,
      cssRules: css.rules.length,
      jsSymbols: js.symbols.length,
      diagnostics,
      bytes: assets.reduce((sum, f) => sum + f.content.length, 0),
      parseMs: performance.now() - started,
      truncatedBlocks,
    },
  };
}
