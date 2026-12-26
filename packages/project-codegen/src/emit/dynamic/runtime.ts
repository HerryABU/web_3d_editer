/**
 * 生成到独立项目里的 src/dynamic.ts 运行时源码。
 * 与 @web3d/formula-core 保持同一套自然书写语法（√ log ln 分数 隐式乘法 条件比较），
 * 提供模块级动态变量 store（各页面块共享）以及公式 / 状态机文本 / 模板插值求值。
 * 注意：模板字符串内不能出现反引号和 ${，运行时代码用字符串拼接。
 */
export const DYNAMIC_RUNTIME_SOURCE = String.raw`import { VARIABLES } from './content';

type Num = number;
type Val = number | boolean;

interface Tok { type: string; text: string; value?: number }

interface Spec { min: number; max: number; fn: (...args: number[]) => number }

const CONSTANTS: Record<string, number> = { pi: Math.PI, 'π': Math.PI, e: Math.E, tau: Math.PI * 2, 'τ': Math.PI * 2 };

const FUNCTIONS: Record<string, Spec> = {
  sqrt: { min: 1, max: 1, fn: (x) => Math.sqrt(x) },
  cbrt: { min: 1, max: 1, fn: (x) => Math.cbrt(x) },
  root: { min: 2, max: 2, fn: (n, x) => (n === 0 ? NaN : Math.sign(x) * Math.pow(Math.abs(x), 1 / n)) },
  abs: { min: 1, max: 1, fn: (x) => Math.abs(x) },
  ln: { min: 1, max: 1, fn: (x) => Math.log(x) },
  log: { min: 1, max: 2, fn: (x, base = 10) => Math.log(x) / Math.log(base) },
  lg: { min: 1, max: 1, fn: (x) => Math.log10(x) },
  exp: { min: 1, max: 1, fn: (x) => Math.exp(x) },
  sin: { min: 1, max: 1, fn: (x) => Math.sin(x) },
  cos: { min: 1, max: 1, fn: (x) => Math.cos(x) },
  tan: { min: 1, max: 1, fn: (x) => Math.tan(x) },
  asin: { min: 1, max: 1, fn: (x) => Math.asin(x) },
  acos: { min: 1, max: 1, fn: (x) => Math.acos(x) },
  atan: { min: 1, max: 1, fn: (x) => Math.atan(x) },
  sinh: { min: 1, max: 1, fn: (x) => Math.sinh(x) },
  cosh: { min: 1, max: 1, fn: (x) => Math.cosh(x) },
  tanh: { min: 1, max: 1, fn: (x) => Math.tanh(x) },
  floor: { min: 1, max: 1, fn: (x) => Math.floor(x) },
  ceil: { min: 1, max: 1, fn: (x) => Math.ceil(x) },
  round: { min: 1, max: 2, fn: (x, digits = 0) => { const scale = Math.pow(10, digits); return Math.round(x * scale) / scale; } },
  sign: { min: 1, max: 1, fn: (x) => Math.sign(x) },
  pow: { min: 2, max: 2, fn: (a, b) => Math.pow(a, b) },
  mod: { min: 2, max: 2, fn: (a, b) => a % b },
  hypot: { min: 2, max: 8, fn: (...args) => Math.hypot(...args) },
  min: { min: 1, max: 8, fn: (...args) => Math.min(...args) },
  max: { min: 1, max: 8, fn: (...args) => Math.max(...args) },
};

const REPLACEMENTS: Record<string, string> = {
  '（': '(', '）': ')', '，': ',', '＋': '+', '－': '-', '−': '-', '–': '-',
  '×': '*', '·': '*', '∗': '*', '÷': '/', '≤': '<=', '≥': '>=', '≠': '!=',
  '²': '^2', '³': '^3', '　': ' ',
};

function normalize(source: string): string {
  let out = '';
  for (const ch of source) {
    if (ch >= '０' && ch <= '９') { out += String.fromCharCode(ch.charCodeAt(0) - 0xfee0); continue; }
    out += REPLACEMENTS[ch] ?? ch;
  }
  return out;
}

function lex(source: string): Tok[] {
  const input = normalize(source);
  const out: Tok[] = [];
  let i = 0;
  while (i < input.length) {
    const rest = input.slice(i);
    const ch = input[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    const num = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest);
    if (num) { out.push({ type: 'num', text: num[0], value: Number(num[0]) }); i += num[0].length; continue; }
    const id = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(rest);
    if (id) { out.push({ type: 'id', text: id[0] }); i += id[0].length; continue; }
    if (ch === '√') { out.push({ type: 'sqrt', text: ch }); i += 1; continue; }
    if (ch === '(') { out.push({ type: 'lparen', text: ch }); i += 1; continue; }
    if (ch === ')') { out.push({ type: 'rparen', text: ch }); i += 1; continue; }
    if (ch === ',') { out.push({ type: 'comma', text: ch }); i += 1; continue; }
    const two = input.slice(i, i + 2);
    if (['<=', '>=', '==', '!=', '&&', '||'].includes(two)) { out.push({ type: 'op', text: two }); i += 2; continue; }
    if ('+-*/%^<>!'.includes(ch)) { out.push({ type: 'op', text: ch }); i += 1; continue; }
    if (ch === '=') { out.push({ type: 'op', text: '==' }); i += 1; continue; }
    throw new Error('无法识别的字符「' + ch + '」');
  }
  out.push({ type: 'eof', text: '' });
  return out;
}

type Node =
  | { kind: 'num'; value: number }
  | { kind: 'var'; name: string }
  | { kind: 'un'; op: string; arg: Node }
  | { kind: 'bin'; op: string; left: Node; right: Node }
  | { kind: 'call'; name: string; args: Node[] };

class Parser {
  private i = 0;
  constructor(private tokens: Tok[]) {}
  private peek(): Tok { return this.tokens[this.i]; }
  private next(): Tok { return this.tokens[this.i++]; }
  private op(text: string): boolean { const t = this.peek(); return t.type === 'op' && t.text === text; }
  parse(): Node {
    if (this.peek().type === 'eof') throw new Error('公式不能为空');
    const node = this.parseOr();
    if (this.peek().type !== 'eof') throw new Error('多余的内容「' + this.peek().text + '」');
    return node;
  }
  private parseOr(): Node {
    let left = this.parseAnd();
    while (this.op('||')) { this.next(); left = { kind: 'bin', op: '||', left, right: this.parseAnd() }; }
    return left;
  }
  private parseAnd(): Node {
    let left = this.parseCmp();
    while (this.op('&&')) { this.next(); left = { kind: 'bin', op: '&&', left, right: this.parseCmp() }; }
    return left;
  }
  private parseCmp(): Node {
    let left = this.parseAdd();
    while (true) {
      const t = this.peek();
      if (t.type !== 'op' || !['<', '<=', '>', '>=', '==', '!='].includes(t.text)) break;
      this.next();
      left = { kind: 'bin', op: t.text, left, right: this.parseAdd() };
    }
    return left;
  }
  private parseAdd(): Node {
    let left = this.parseMul();
    while (true) {
      const t = this.peek();
      if (t.type !== 'op' || (t.text !== '+' && t.text !== '-')) break;
      this.next();
      left = { kind: 'bin', op: t.text, left, right: this.parseMul() };
    }
    return left;
  }
  private startsPrimary(t: Tok): boolean {
    return t.type === 'num' || t.type === 'id' || t.type === 'lparen' || t.type === 'sqrt';
  }
  private parseMul(): Node {
    let left = this.parseUnary();
    while (true) {
      const t = this.peek();
      if (t.type === 'op' && ['*', '/', '%'].includes(t.text)) {
        this.next();
        left = { kind: 'bin', op: t.text, left, right: this.parseUnary() };
        continue;
      }
      if (this.startsPrimary(t)) { left = { kind: 'bin', op: '*', left, right: this.parseUnary() }; continue; }
      break;
    }
    return left;
  }
  private parseUnary(): Node {
    const t = this.peek();
    if (t.type === 'op' && ['-', '+', '!'].includes(t.text)) {
      this.next();
      return { kind: 'un', op: t.text, arg: this.parseUnary() };
    }
    if (t.type === 'sqrt') { this.next(); return { kind: 'un', op: 'sqrt', arg: this.parseUnary() }; }
    return this.parsePower();
  }
  private parsePower(): Node {
    const base = this.parsePrimary();
    if (this.op('^')) { this.next(); return { kind: 'bin', op: '^', left: base, right: this.parseUnary() }; }
    return base;
  }
  private parsePrimary(): Node {
    const t = this.next();
    if (t.type === 'num') return { kind: 'num', value: t.value ?? 0 };
    if (t.type === 'lparen') {
      const inner = this.parseOr();
      if (this.next().type !== 'rparen') throw new Error('缺少右括号 ")"');
      return inner;
    }
    if (t.type === 'sqrt') return { kind: 'un', op: 'sqrt', arg: this.parseUnary() };
    if (t.type === 'id') {
      if (this.peek().type === 'lparen') {
        const spec = FUNCTIONS[t.text];
        if (!spec) throw new Error('未知函数「' + t.text + '」');
        this.next();
        const args: Node[] = [];
        if (this.peek().type !== 'rparen') {
          while (true) {
            args.push(this.parseOr());
            if (this.peek().type === 'comma') { this.next(); continue; }
            break;
          }
        }
        if (this.next().type !== 'rparen') throw new Error('函数「' + t.text + '」缺少右括号');
        if (args.length < spec.min || args.length > spec.max) throw new Error('函数「' + t.text + '」参数个数不正确');
        return { kind: 'call', name: t.text, args };
      }
      return { kind: 'var', name: t.text };
    }
    if (t.type === 'eof') throw new Error('公式不完整，缺少运算数');
    throw new Error('此处不应出现「' + t.text + '」');
  }
}

function asNumber(v: Val, what: string): number {
  if (typeof v === 'boolean') throw new Error(what + '需要数值，但得到布尔值');
  return v;
}

function evalNode(node: Node, scope: Record<string, number>): Val {
  switch (node.kind) {
    case 'num': return node.value;
    case 'var': {
      if (Object.prototype.hasOwnProperty.call(CONSTANTS, node.name)) return CONSTANTS[node.name];
      const v = scope[node.name];
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('缺少变量「' + node.name + '」的数值');
      return v;
    }
    case 'un': {
      if (node.op === 'sqrt') {
        const x = asNumber(evalNode(node.arg, scope), '开方');
        if (x < 0) throw new Error('负数不能开平方');
        return Math.sqrt(x);
      }
      if (node.op === '!') { const v = evalNode(node.arg, scope); return !(typeof v === 'boolean' ? v : v !== 0); }
      const x = asNumber(evalNode(node.arg, scope), '正负号');
      return node.op === '-' ? -x : x;
    }
    case 'bin': {
      if (node.op === '&&' || node.op === '||') {
        const truthy = (v: Val) => (typeof v === 'boolean' ? v : v !== 0);
        const l = truthy(evalNode(node.left, scope));
        if (node.op === '&&') return l && truthy(evalNode(node.right, scope));
        return l || truthy(evalNode(node.right, scope));
      }
      if (['<', '<=', '>', '>=', '==', '!='].includes(node.op)) {
        const l = asNumber(evalNode(node.left, scope), '比较');
        const r = asNumber(evalNode(node.right, scope), '比较');
        if (node.op === '<') return l < r;
        if (node.op === '<=') return l <= r;
        if (node.op === '>') return l > r;
        if (node.op === '>=') return l >= r;
        if (node.op === '==') return l === r;
        return l !== r;
      }
      const l = asNumber(evalNode(node.left, scope), '运算');
      const r = asNumber(evalNode(node.right, scope), '运算');
      if ((node.op === '/' || node.op === '%') && r === 0) throw new Error('除数不能为 0');
      let result: number;
      if (node.op === '+') result = l + r;
      else if (node.op === '-') result = l - r;
      else if (node.op === '*') result = l * r;
      else if (node.op === '/') result = l / r;
      else if (node.op === '%') result = l % r;
      else if (node.op === '^') result = Math.pow(l, r);
      else throw new Error('不支持的运算符「' + node.op + '」');
      if (!Number.isFinite(result)) throw new Error('数学结果无定义');
      return result;
    }
    case 'call': {
      const spec = FUNCTIONS[node.name];
      if (!spec) throw new Error('未知函数「' + node.name + '」');
      const args = node.args.map((arg) => asNumber(evalNode(arg, scope), '函数参数'));
      const result = spec.fn(...args);
      if (!Number.isFinite(result)) throw new Error('函数「' + node.name + '」的结果无定义');
      return result;
    }
  }
}

function formatNumber(value: number, precision: number): string {
  if (!Number.isFinite(value)) return String(value);
  const digits = Math.max(0, Math.min(12, Math.trunc(precision)));
  const rounded = Number(value.toFixed(digits));
  if (Object.is(rounded, -0)) return '0';
  return String(rounded);
}

const scope: Record<string, number> = { ...VARIABLES };
const listeners = new Set<() => void>();

export function getScope(): Record<string, number> { return scope; }

export function setVariable(name: string, value: number): void {
  if (!name || !Number.isFinite(value)) return;
  scope[name] = value;
  for (const listener of [...listeners]) listener();
}

export function subscribeScope(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export interface FormulaRuntimeResult { value?: number; display?: string; error?: string }

export function evaluateFormula(source: string, precision = 4): FormulaRuntimeResult {
  try {
    const value = asNumber(evalNode(new Parser(lex(source)).parse(), scope), '公式');
    return { value, display: formatNumber(value, precision) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

function formatValue(value: Val, precision: number, isTemplate: boolean): string {
  if (typeof value === 'boolean') return isTemplate ? (value ? '是' : '否') : String(value);
  return formatNumber(value, precision);
}

export function renderTemplate(template: string, precision = 4): { text: string; errors: string[] } {
  const errors: string[] = [];
  const text = template.replace(/\{([^{}]+)\}/g, (whole, raw: string) => {
    const expr = raw.trim();
    if (!expr) return whole;
    try {
      return formatValue(evalNode(new Parser(lex(expr)).parse(), scope), precision, true);
    } catch (error) {
      errors.push('{' + expr + '}：' + (error instanceof Error ? error.message : String(error)));
      return whole;
    }
  });
  return { text, errors };
}

export interface StateCaseLike { label?: string; when?: string; text: string }

export function evaluateStateText(cases: StateCaseLike[], precision = 4): { index: number; text: string; errors: string[] } {
  if (!cases.length) return { index: -1, text: '', errors: ['还没有配置状态'] };
  const errors: string[] = [];
  let fallback = -1;
  let selected = -1;
  for (let i = 0; i < cases.length; i += 1) {
    const condition = (cases[i].when || '').trim();
    if (!condition) { if (fallback < 0) fallback = i; continue; }
    try {
      const value = evalNode(new Parser(lex(condition)).parse(), scope);
      if (typeof value === 'boolean' ? value : value !== 0) { selected = i; break; }
    } catch (error) {
      errors.push('条件「' + condition + '」：' + (error instanceof Error ? error.message : String(error)));
    }
  }
  const index = selected >= 0 ? selected : fallback >= 0 ? fallback : 0;
  const rendered = renderTemplate(cases[index].text, precision);
  return { index, text: rendered.text, errors: [...errors, ...rendered.errors] };
}

function nodeVars(node: Node, out: string[]): void {
  if (node.kind === 'var') {
    if (!Object.prototype.hasOwnProperty.call(CONSTANTS, node.name) && !out.includes(node.name)) out.push(node.name);
  } else if (node.kind === 'un') nodeVars(node.arg, out);
  else if (node.kind === 'bin') { nodeVars(node.left, out); nodeVars(node.right, out); }
  else if (node.kind === 'call') { for (const arg of node.args) nodeVars(arg, out); }
}

function collectExprVars(expr: string, out: string[]): void {
  try { nodeVars(new Parser(lex(expr)).parse(), out); } catch { /* 编辑中不完整表达式忽略 */ }
}

function collectTemplateVars(template: string, out: string[]): void {
  const re = /\{([^{}]+)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(template))) collectExprVars(m[1].trim(), out);
}

export function usedVariables(blocks: Array<Record<string, unknown>>): string[] {
  const out: string[] = [];
  for (const block of blocks) {
    if (block.type === 'formula' && typeof block.source === 'string') collectExprVars(block.source, out);
    else if (block.type === 'stateText' && Array.isArray(block.states)) {
      for (const state of block.states as Array<Record<string, unknown>>) {
        if (typeof state.when === 'string') collectExprVars(state.when, out);
        if (typeof state.text === 'string') collectTemplateVars(state.text, out);
      }
    } else if (block.type === 'textbox' && block.dynamic === true && typeof block.text === 'string') {
      collectTemplateVars(block.text, out);
    }
  }
  return out;
}
`;
