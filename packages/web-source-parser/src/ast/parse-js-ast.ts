import { parse as acornParse, type Node as AcornNode } from 'acorn';
import type { AstRange, JsAstDocument, JsAstSymbol } from './types.ts';
import { lineStartIndex, makeRangeFromStarts } from './ids.ts';
import { scanJs } from '../js/scan-js.ts';

const SKIP_KEYS = new Set(['loc', 'start', 'end', 'type', 'range', 'raw', 'sourceType', 'leadingComments', 'trailingComments']);

function toRange(starts: number[], start: number | undefined, end: number | undefined): AstRange | undefined {
  return typeof start === 'number' && typeof end === 'number' ? makeRangeFromStarts(starts, start, end) : undefined;
}

/** 迭代遍历 acorn AST（无递归，适配超大内联脚本）。 */
function walkAst(root: AcornNode, starts: number[], visit: (node: Record<string, unknown>, starts: number[]) => void): void {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const item = stack.pop();
    if (!item || typeof item !== 'object') continue;
    if (Array.isArray(item)) {
      for (let i = item.length - 1; i >= 0; i -= 1) stack.push(item[i]);
      continue;
    }
    const node = item as Record<string, unknown>;
    if (typeof node.type === 'string') visit(node, starts);
    for (const [key, value] of Object.entries(node)) {
      if (SKIP_KEYS.has(key) || !value || typeof value !== 'object') continue;
      stack.push(value);
    }
  }
}

function identifierName(node: unknown): string | null {
  if (!node || typeof node !== 'object') return null;
  const n = node as Record<string, unknown>;
  if (n.type === 'Identifier') return String(n.name);
  if (n.type === 'Literal') return String(n.value ?? '');
  if (n.type === 'MemberExpression') {
    const obj = identifierName(n.object);
    const prop = n.computed ? '' : identifierName(n.property);
    return obj && prop ? `${obj}.${prop}` : obj;
  }
  return null;
}

/** Acorn ESTree AST + 词法扫描回退：既拿真 AST 符号与调用，又保证任意脏 JS 不崩溃。 */
export function parseJsAst(source: string): JsAstDocument {
  const input = source.replace(/^\uFEFF/, '');
  let tree: AcornNode | null = null;
  const diagnostics: JsAstDocument['diagnostics'] = [];
  const options = {
    ecmaVersion: 'latest' as const,
    locations: true,
    allowReturnOutsideFunction: true,
    allowAwaitOutsideFunction: true,
    allowImportExportEverywhere: true,
    allowHashBang: true,
    allowSuperOutsideMethod: true,
    allowNewTargetOutsideFunction: true,
  };
  for (const sourceType of ['module', 'script'] as const) {
    try { tree = acornParse(input, { ...options, sourceType }); break; }
    catch (err) {
      if (sourceType === 'script') {
        const e = err as { pos?: number; message?: string };
        diagnostics.push({ code: 'js-ast-fallback', message: e.message || 'JS AST 解析失败，已回退词法扫描', line: 1, col: e.pos || 1 });
      }
    }
  }
  if (!tree) {
    const scanned = scanJs(input);
    return {
      source: input,
      symbols: scanned.symbols.map((name) => ({ name, kind: 'variable' as const })),
      imports: scanned.imports,
      exports: scanned.exports,
      calls: [],
      diagnostics: [
        ...diagnostics,
        ...scanned.diagnostics.map((message) => ({ code: 'js-lexical', message, line: 1, col: 1 })),
      ],
      strictAst: false,
    };
  }

  const symbols: JsAstSymbol[] = [];
  const imports: string[] = [];
  const exports: string[] = [];
  const calls: string[] = [];
  const importsSeen = new Set<string>();
  const exportsSeen = new Set<string>();
  const callsSeen = new Set<string>();
  walkAst(tree as unknown as AcornNode, lineStartIndex(input), (node, starts) => {
    const range = toRange(starts, node.start as number | undefined, node.end as number | undefined);
    switch (node.type) {
      case 'ImportDeclaration': {
        const spec = identifierName(node.source);
        if (spec && !importsSeen.has(spec)) { importsSeen.add(spec); imports.push(spec); symbols.push({ name: spec, kind: 'import', source: spec, range }); }
        break;
      }
      case 'ExportNamedDeclaration':
      case 'ExportAllDeclaration':
      case 'ExportDefaultDeclaration': {
        const spec = node.type === 'ExportAllDeclaration' ? identifierName(node.source) : null;
        if (spec && !importsSeen.has(spec)) { importsSeen.add(spec); imports.push(spec); }
        const decl = node.declaration as Record<string, unknown> | undefined;
        const name = decl ? declarationName(decl) : node.type === 'ExportDefaultDeclaration' ? 'default' : null;
        if (name && !exportsSeen.has(name)) { exportsSeen.add(name); exports.push(name); symbols.push({ name, kind: 'export', range }); }
        if (Array.isArray(node.specifiers)) {
          for (const s of node.specifiers) {
            const exported = identifierName((s as Record<string, unknown>).exported);
            if (exported && !exportsSeen.has(exported)) { exportsSeen.add(exported); exports.push(exported); }
          }
        }
        break;
      }
      case 'FunctionDeclaration':
      case 'ClassDeclaration': {
        const name = declarationName(node);
        if (name) symbols.push({ name, kind: node.type === 'FunctionDeclaration' ? 'function' : 'class', range });
        break;
      }
      case 'VariableDeclarator': {
        const name = identifierName(node.id);
        if (name) symbols.push({ name, kind: 'variable', range });
        break;
      }
      case 'CallExpression': {
        const name = identifierName(node.callee);
        if (name && !callsSeen.has(name)) { callsSeen.add(name); calls.push(name); symbols.push({ name, kind: 'call', range }); }
        break;
      }
    }
  });
  return {
    source: input,
    symbols,
    imports: imports.sort(),
    exports: exports.sort(),
    calls: calls.sort(),
    diagnostics,
    strictAst: true,
  };
}

function declarationName(node: Record<string, unknown>): string | null {
  if (node.type === 'ExportDefaultDeclaration') return 'default';
  const id = node.id ?? node.declarator;
  return identifierName(id);
}
