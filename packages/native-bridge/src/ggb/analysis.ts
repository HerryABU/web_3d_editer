import type { CodeAnalysis } from './types.ts';

/** 纯 TS 源码静态分析回退，语义与 rust-core.analyzeCode 一致。 */
export function analyzeCodeFallback(source: string): CodeAnalysis {
  const imports = new Set<string>();
  const exports = new Set<string>();
  const symbols = new Set<string>();
  const diagnostics: string[] = [];
  const stack: Array<{ ch: string; line: number }> = [];
  let quote: string | null = null;
  let line = 1;
  let stringStartLine = 1;
  let lineComment = false;
  let blockComment = false;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '\n') {
      line += 1;
      lineComment = false;
      if (quote && quote !== '`' && stringStartLine === line - 1) {
        diagnostics.push(`第 ${stringStartLine} 行：字符串未闭合`);
        quote = null;
      }
      continue;
    }
    if (lineComment) continue;
    if (blockComment) {
      if (ch === '*' && source[i + 1] === '/') { blockComment = false; i += 1; }
      continue;
    }
    if (quote) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && source[i + 1] === '/') { lineComment = true; i += 1; continue; }
    if (ch === '/' && source[i + 1] === '*') { blockComment = true; i += 1; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; stringStartLine = line; continue; }
    if ('([{'.includes(ch)) { stack.push({ ch, line }); continue; }
    if (')]}'.includes(ch)) {
      const open = ch === ')' ? '(' : ch === ']' ? '[' : '{';
      const top = stack.pop();
      if (!top) diagnostics.push(`第 ${line} 行：多余的 ${ch}`);
      else if (top.ch !== open) diagnostics.push(`第 ${line} 行：${ch} 与第 ${top.line} 行的 ${top.ch} 不匹配`);
      continue;
    }
    if (source.startsWith('import', i) && (i === 0 || !/[\w$]/.test(source[i - 1]))) {
      const rest = source.slice(i);
      const direct = /^import\s*['"]([^'"]+)['"]/.exec(rest)?.[1];
      const from = /^import[\s\S]*?\bfrom\s*['"]([^'"]+)['"]/.exec(rest)?.[1];
      const spec = direct || from;
      if (spec) imports.add(spec);
    }
    if (source.startsWith('export', i) && (i === 0 || !/[\w$]/.test(source[i - 1]))) {
      let j = i + 6;
      while (/\s/.test(source[j] || '')) j += 1;
      if (source.startsWith('default', j)) { exports.add('default'); j += 7; while (/\s/.test(source[j] || '')) j += 1; }
      const kw = ['const', 'let', 'var', 'function', 'class', 'interface', 'type', 'async'].find((word) => source.startsWith(word, j));
      if (kw) {
        j += kw.length;
        while (/\s/.test(source[j] || '')) j += 1;
        const match = /^[\w$]+/.exec(source.slice(j));
        if (match) { exports.add(match[0]); symbols.add(match[0]); }
      }
    }
    const decl = ['const', 'let', 'var', 'function', 'class', 'interface', 'type', 'async']
      .find((word) => source.startsWith(word, i) && (i === 0 || !/[\w$]/.test(source[i - 1])));
    if (decl) {
      let j = i + decl.length;
      while (/\s/.test(source[j] || '')) j += 1;
      const match = /^[\w$]+/.exec(source.slice(j));
      if (match) symbols.add(match[0]);
    }
  }
  if (quote) diagnostics.push(`第 ${stringStartLine} 行：${quote} 未闭合`);
  if (blockComment) diagnostics.push('块注释未闭合');
  for (const item of stack) diagnostics.push(`第 ${item.line} 行：${item.ch} 未闭合`);
  return {
    lines: source.length ? source.split(/\r?\n/).filter((line, i, arr) => i < arr.length - 1 || line !== '').length : 0,
    imports: [...imports].sort(),
    exports: [...exports].sort(),
    symbols: [...symbols].sort(),
    diagnostics,
  };
}

/** 纯 TS 行索引回退，语义与 cpp-render.sourceLineIndex 一致。 */
export function sourceLineIndexFallback(text: string): Uint32Array {
  const offsets: number[] = [0];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\n') offsets.push(i + 1);
  }
  offsets.push(text.length);
  return new Uint32Array(offsets);
}

/** 纯 TS 严格 UTF-8 校验回退。 */
export function utf8ValidFallback(text: string): boolean {
  try {
    const bytes = new TextEncoder().encode(text);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes) === text;
  } catch {
    return false;
  }
}
