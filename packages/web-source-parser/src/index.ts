import type { SourceBundleSummary } from './types.ts';
import { parseHtml } from './html/parse-html.ts';
import { parseCss } from './css/parse-css.ts';
import { parseJs } from './js/parse-js.ts';

export * from './types.ts';
export * from './ast/types.ts';
export { parseHtml, parseAttributes, findTags, tagAttr } from './html/parse-html.ts';
export { parseCss } from './css/parse-css.ts';
export { parseJs } from './js/parse-js.ts';
export { scanJs } from './js/scan-js.ts';
export { parseHtmlAst } from './ast/parse-html-ast.ts';
export { serializeHtmlAst, serializeNodeSpec, serializeOpenTag } from './ast/serialize-html-ast.ts';
export { applyHtmlAstEdit, applyHtmlAstEdits } from './ast/edit-html-ast.ts';
export { walkNodes, reindexAst, makeRange, refreshAstLines } from './ast/ids.ts';
export { parseCssAst, applyCssAstEdit } from './ast/parse-css-ast.ts';
export { parseJsAst } from './ast/parse-js-ast.ts';
export { importThirdPartyHtml } from './import/third-party.ts';

/** 联合解析 HTML 内联脚本 / 样式与外部 JS / CSS 片段。 */
export function parseWebSourceBundle(html: string, externalJs = '', externalCss = ''): SourceBundleSummary {
  const parsedHtml = parseHtml(html);
  const scriptSources = parsedHtml.scripts.map((tag) => tag.text).filter(Boolean);
  const styleSources = parsedHtml.styles.map((tag) => tag.text).filter(Boolean);
  const externalImports = parsedHtml.links
    .filter((link) => (link.attrs.rel || '').toLowerCase().includes('stylesheet') && link.attrs.href)
    .map((link) => link.attrs.href);
  const css = parseCss([...styleSources, externalCss].join('\n'));
  css.imports.push(...externalImports);
  const js = parseJs([...scriptSources, externalJs].join('\n'));
  return { html: parsedHtml, css, js, scriptSources, styleSources };
}

/** 从 HTML 中鲁棒提取 SPA 步骤（data-spa-step / section.pub-page）。 */
export function extractHtmlSteps(html: string): Array<{ index: number; title: string; text: string }> {
  const doc = parseHtml(html);
  return doc.steps
    .map((tag, order) => ({
      index: Number(tag.attrs['data-spa-step'] ?? order),
      title: tag.attrs['data-title'] || tag.attrs.title || `步骤 ${order + 1}`,
      text: tag.text.trim(),
    }))
    .sort((a, b) => a.index - b.index);
}
