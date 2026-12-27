import type { CssDeclaration, CssDocument, CssRule } from '../types.ts';

function extractUrls(value: string): string[] {
  const urls: string[] = [];
  for (const match of value.matchAll(/url\(\s*['"]?([^)'"]+)['"]?\s*\)/gi)) urls.push(match[1]);
  return urls;
}

/** 按分号切分声明，忽略引号与括号内的分号。 */
function splitDeclarations(body: string): CssDeclaration[] {
  const out: CssDeclaration[] = [];
  let buffer = '';
  let quote: string | null = null;
  let depth = 0;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (quote) {
      buffer += ch;
      if (ch === '\\' && i + 1 < body.length) { buffer += body[i + 1]; i += 1; }
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; buffer += ch; continue; }
    if (ch === '(') depth += 1;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ';' && depth === 0) {
      const colon = buffer.indexOf(':');
      if (colon > 0) out.push({ property: buffer.slice(0, colon).trim(), value: buffer.slice(colon + 1).trim() });
      buffer = '';
      continue;
    }
    buffer += ch;
  }
  const colon = buffer.indexOf(':');
  if (colon > 0) out.push({ property: buffer.slice(0, colon).trim(), value: buffer.slice(colon + 1).trim() });
  return out;
}

/** 鲁棒 CSS 扫描：容忍未闭合注释、字符串与大括号，提取规则、@import 与 url() 引用。 */
export function parseCss(source: string): CssDocument {
  const css = source.replace(/^\uFEFF/, '');
  const rules: CssRule[] = [];
  const imports: string[] = [];
  const urls: string[] = [];
  const diagnostics: string[] = [];
  let i = 0;
  let selector = '';
  let quote: string | null = null;

  while (i < css.length) {
    const ch = css[i];
    if (quote) {
      if (ch === '\\' && i + 1 < css.length) { i += 2; continue; }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      if (end < 0) { diagnostics.push('CSS 注释未闭合'); break; }
      i = end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; i += 1; continue; }
    if (ch === '{') {
      const head = selector.trim();
      selector = '';
      let body = '';
      let depth = 1;
      let bodyQuote: string | null = null;
      i += 1;
      while (i < css.length && depth > 0) {
        const c = css[i];
        if (bodyQuote) {
          body += c;
          if (c === '\\' && i + 1 < css.length) { body += css[i + 1]; i += 2; continue; }
          if (c === bodyQuote) bodyQuote = null;
          i += 1;
          continue;
        }
        if (c === '"' || c === "'") { bodyQuote = c; body += c; i += 1; continue; }
        if (c === '/' && css[i + 1] === '*') {
          const commentEnd = css.indexOf('*/', i + 2);
          i = commentEnd < 0 ? css.length : commentEnd + 2;
          continue;
        }
        if (c === '{') depth += 1;
        if (c === '}') depth -= 1;
        if (depth > 0) body += c;
        i += 1;
      }
      if (depth > 0) diagnostics.push('CSS 规则块未闭合');
      const declarations = splitDeclarations(body);
      const ruleUrls = declarations.flatMap((decl) => extractUrls(decl.value));
      urls.push(...ruleUrls);
      if (/^@import\b/i.test(head)) {
        const match = /['"]([^'"]+)['"]|url\(\s*['"]?([^)'"]+)/i.exec(head);
        if (match) imports.push(match[1] || match[2]);
      } else {
        rules.push({ selector: head, declarations, atRule: head.startsWith('@') ? head : undefined, urls: ruleUrls });
      }
      continue;
    }
    if (ch === ';' && selector.trim().startsWith('@import')) {
      const match = /['"]([^'"]+)['"]/.exec(selector);
      if (match) imports.push(match[1]);
      selector = '';
      i += 1;
      continue;
    }
    selector += ch;
    i += 1;
  }
  if (quote) diagnostics.push('CSS 字符串未闭合');
  if (selector.trim()) diagnostics.push('CSS 末尾存在未完成的规则');
  return { rules, imports, urls, diagnostics };
}
