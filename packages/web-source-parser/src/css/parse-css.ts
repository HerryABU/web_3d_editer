import type { CssDocument } from '../types.ts';
import { parseCssAst } from '../ast/parse-css-ast.ts';

/** 兼容旧签名：底层已升级为 PostCSS AST。 */
export function parseCss(source: string): CssDocument {
  const ast = parseCssAst(source);
  return {
    rules: ast.rules.map((rule) => ({
      selector: rule.selector,
      declarations: rule.declarations.map((d) => ({ property: d.property, value: d.value })),
      atRule: rule.atRule,
      urls: rule.urls,
    })),
    imports: ast.imports,
    urls: ast.urls,
    diagnostics: ast.diagnostics.map((d) => `第 ${d.line} 行：${d.message}`),
  };
}
