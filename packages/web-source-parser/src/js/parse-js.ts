import type { JsDocument } from '../types.ts';
import { parseJsAst } from '../ast/parse-js-ast.ts';

/** 兼容旧签名：底层已升级为 Acorn ESTree AST + 词法回退。 */
export function parseJs(source: string): JsDocument {
  const ast = parseJsAst(source);
  return {
    imports: ast.imports,
    exports: ast.exports,
    symbols: ast.symbols.map((s) => s.name),
    diagnostics: ast.diagnostics.map((d) => d.message),
  };
}
