import type { JsDocument } from '../types.ts';

function isIdent(ch: string | undefined): boolean {
  return ch !== undefined && /[\w$]/.test(ch);
}

/** 词法扫描回退：acorn 无法解析的超损害 JS 仍能提取 import/export 与符号。 */
export function scanJs(source: string): JsDocument {
  const code = source.replace(/^\uFEFF/, '');
  const imports = new Set<string>();
  const exports = new Set<string>();
  const symbols = new Set<string>();
  const diagnostics: string[] = [];
  const stack: string[] = [];
  let quote: string | null = null;
  let lineComment = false;
  let blockComment = false;
  let line = 1;

  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === '\n') {
      line += 1;
      lineComment = false;
      if (quote && quote !== '`' && code[i - 1] !== '\\') {
        diagnostics.push(`第 ${line - 1} 行：字符串未闭合`);
        quote = null;
      }
      continue;
    }
    if (lineComment) continue;
    if (blockComment) {
      if (ch === '*' && code[i + 1] === '/') { blockComment = false; i += 1; }
      continue;
    }
    if (quote) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && code[i + 1] === '/') { lineComment = true; i += 1; continue; }
    if (ch === '/' && code[i + 1] === '*') { blockComment = true; i += 1; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if ('([{'.includes(ch)) { stack.push(ch); continue; }
    if (')]}'.includes(ch)) {
      const open = ch === ')' ? '(' : ch === ']' ? '[' : '{';
      const top = stack.pop();
      if (!top) diagnostics.push(`第 ${line} 行：多余的 ${ch}`);
      else if (top !== open) diagnostics.push(`第 ${line} 行：${ch} 与 ${top} 不匹配`);
      continue;
    }
    if (code.startsWith('import', i) && !isIdent(code[i - 1])) {
      const rest = code.slice(i);
      const spec = /^import\s*['"]([^'"]+)['"]/.exec(rest)?.[1]
        || /^import[\s\S]*?\bfrom\s*['"]([^'"]+)['"]/.exec(rest)?.[1];
      if (spec) imports.add(spec);
    }
    if (code.startsWith('export', i) && !isIdent(code[i - 1])) {
      let j = i + 6;
      while (/\s/.test(code[j] || '')) j += 1;
      if (code.startsWith('default', j)) { exports.add('default'); j += 7; while (/\s/.test(code[j] || '')) j += 1; }
      if (code.startsWith('{', j)) {
        const close = code.indexOf('}', j);
        if (close > j) code.slice(j + 1, close).split(',').map((s) => s.trim().split(/\s+as\s+/).pop()?.trim()).filter(Boolean).forEach((name) => exports.add(name!));
      } else {
        const kw = ['const', 'let', 'var', 'function', 'class', 'interface', 'type', 'async'].find((word) => code.startsWith(word, j));
        if (kw) {
          let k = j + kw.length;
          while (/\s/.test(code[k] || '')) k += 1;
          const match = /^[\w$]+/.exec(code.slice(k));
          if (match) exports.add(match[0]);
        }
      }
    }
    const decl = ['const', 'let', 'var', 'function', 'class', 'interface', 'type', 'async'].find((kw) => code.startsWith(kw, i) && !isIdent(code[i - 1]));
    if (decl) {
      let j = i + decl.length;
      while (/\s/.test(code[j] || '')) j += 1;
      const match = /^[\w$]+/.exec(code.slice(j));
      if (match) {
        symbols.add(match[0]);
        if (code.startsWith('export', i)) exports.add(match[0]);
      }
    }
  }
  if (quote) diagnostics.push(`字符串未闭合：${quote}`);
  if (blockComment) diagnostics.push('块注释未闭合');
  for (const open of stack) diagnostics.push(`未闭合括号：${open}`);
  return { imports: [...imports].sort(), exports: [...exports].sort(), symbols: [...symbols].sort(), diagnostics };
}
