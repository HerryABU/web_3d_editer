import postcss, { type AtRule, type Declaration, type Root, type Rule } from 'postcss';
import type { AstRange, CssAstDocument, CssAstEdit, CssAstRule } from './types.ts';
import { makeRangeFromStarts } from './ids.ts';

function lineStarts(source: string): number[] {
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) if (source[i] === '\n') starts.push(i + 1);
  return starts;
}

function offsetOf(starts: number[], line: number, col: number, sourceLength: number): number {
  const base = starts[Math.min(line - 1, starts.length - 1)] ?? 0;
  return Math.min(sourceLength, base + Math.max(0, col - 1));
}

function rangeOf(source: string, starts: number[], start?: { line: number; column: number }, end?: { line: number; column: number }): AstRange | undefined {
  if (!start) return undefined;
  const s = offsetOf(starts, start.line, start.column, source.length);
  const e = end ? offsetOf(starts, end.line, end.column, source.length) : s;
  return makeRangeFromStarts(starts, s, e);
}

function extractUrls(value: string): string[] {
  const out: string[] = [];
  for (const m of value.matchAll(/url\(\s*['"]?([^)'"]+)['"]?\s*\)/gi)) out.push(m[1]);
  return out;
}

const EMPTY_ROOT = postcss.root();

/** 基于 PostCSS 构建可编辑 CSS AST；语法异常时保留诊断并回退到安全空树。 */
export function parseCssAst(source: string): CssAstDocument {
  const input = source.replace(/^\uFEFF/, '');
  const starts = lineStarts(input);
  const diagnostics: CssAstDocument['diagnostics'] = [];
  let root: Root = EMPTY_ROOT;
  try {
    root = postcss.parse(input, { from: undefined });
  } catch (err) {
    const e = err as { line?: number; column?: number; reason?: string; message?: string };
    const errorOffset = offsetOf(starts, e.line || 1, e.column || 1, input.length);
    let cut = input.lastIndexOf('}', Math.max(0, errorOffset - 1));
    while (cut > 0) {
      try { root = postcss.parse(input.slice(0, cut + 1), { from: undefined }); break; }
      catch { cut = input.lastIndexOf('}', cut - 1); }
    }
    diagnostics.push({
      code: 'css-parse-error',
      message: e.reason || e.message || 'CSS 解析失败，已保留错误前可解析规则',
      line: e.line || 1,
      col: e.column || 1,
    });
  }
  const rules: CssAstRule[] = [];
  const imports: string[] = [];
  const urls: string[] = [];
  let index = 0;
  root.walk((node) => {
    if (node.type === 'atrule') {
      const at = node as AtRule;
      if (at.name.toLowerCase() === 'import') {
        const m = /['"]([^'"]+)['"]|url\(\s*['"]?([^)'"]+)/i.exec(at.params);
        if (m) imports.push(m[1] || m[2]);
      }
      return;
    }
    if (node.type !== 'rule') return;
    const rule = node as Rule;
    const declarations: CssAstRule['declarations'] = [];
    rule.walkDecls((decl: Declaration) => {
      const range = rangeOf(input, starts, decl.source?.start, decl.source?.end);
      declarations.push({
        property: decl.prop,
        value: decl.value,
        important: Boolean(decl.important),
        range,
      });
      urls.push(...extractUrls(decl.value));
    });
    const selectorRange = rangeOf(input, starts, rule.source?.start, undefined);
    const brace = selectorRange ? input.indexOf('{', selectorRange.start) : -1;
    if (selectorRange && brace > selectorRange.start) selectorRange.end = brace;
    rules.push({
      id: `c${index++}`,
      selector: rule.selector,
      declarations,
      atRule: rule.parent && rule.parent.type === 'atrule' ? `@${(rule.parent as AtRule).name} ${(rule.parent as AtRule).params}` : undefined,
      range: rangeOf(input, starts, rule.source?.start, rule.source?.end),
      urls: declarations.flatMap((d) => extractUrls(d.value)),
    });
  });
  return { source: input, rules, imports, urls, diagnostics };
}

/** 对 CSS AST 做精确源码补丁。 */
export function applyCssAstEdit(doc: CssAstDocument, edit: CssAstEdit): { ast: CssAstDocument; source: string; description: string } {
  const rule = doc.rules.find((r) => r.id === edit.ruleId);
  if (!rule) throw new Error(`CSS 规则不存在：${edit.ruleId}`);
  const src = doc.source;
  let start = 0;
  let end = src.length;
  let text = src;
  let description = '';

  if (edit.type === 'set-selector') {
    if (!rule.range) throw new Error('该 CSS 规则没有源码位置');
    const brace = src.indexOf('{', rule.range.start);
    if (brace < 0) throw new Error('无法定位 CSS 规则选择器');
    start = rule.range.start;
    end = brace;
    text = ` ${edit.selector} `;
    description = `设置选择器 ${edit.selector}`;
  } else if (edit.type === 'set-declaration') {
    const decl = rule.declarations.find((d) => d.property.toLowerCase() === edit.property.toLowerCase());
    if (!decl) {
      const brace = src.indexOf('{', rule.range?.start ?? 0);
      if (brace < 0) throw new Error('无法定位 CSS 规则块');
      start = brace + 1;
      end = brace + 1;
      text = `\n  ${edit.property}: ${edit.value};`;
      description = `添加声明 ${edit.property}`;
    } else if (!decl.range) {
      throw new Error('该 CSS 声明没有源码位置');
    } else {
      const colon = src.indexOf(':', decl.range.start);
      if (colon < 0 || colon >= decl.range.end) throw new Error('无法定位 CSS 声明冒号');
      start = colon;
      end = decl.range.end;
      if (src[end] === ';') end += 1;
      text = `: ${edit.value}${decl.important ? ' !important' : ''};`;
      description = `设置 ${decl.property}: ${edit.value}`;
    }
  } else {
    const decl = rule.declarations.find((d) => d.property.toLowerCase() === edit.property.toLowerCase());
    if (!decl || !decl.range) throw new Error(`CSS 声明不存在或无源码位置：${edit.property}`);
    start = decl.range.start;
    while (start > 0 && /\s/.test(src[start - 1])) start -= 1;
    end = decl.range.end;
    if (src[end] === ';') end += 1;
    text = '';
    description = `删除声明 ${decl.property}`;
  }
  const patched = src.slice(0, start) + text + src.slice(end);
  return { ast: parseCssAst(patched), source: patched, description };
}
