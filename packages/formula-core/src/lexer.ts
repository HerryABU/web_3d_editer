import type { BinaryOperator, ExprNode, UnaryOperator } from './ast.ts';
import { FormulaError } from './ast.ts';
import { CONSTANTS, FUNCTIONS } from './functions.ts';

export type TokenType = 'number' | 'ident' | 'operator' | 'lparen' | 'rparen' | 'comma' | 'sqrt' | 'eof';

export interface Token {
  type: TokenType;
  text: string;
  value?: number;
  position: number;
}

const IDENT_START = /[\p{L}_]/u;
const IDENT_PART = /[\p{L}\p{N}_]/u;

const REPLACEMENTS: Record<string, string> = {
  '（': '(', '）': ')', '，': ',', '＋': '+', '－': '-', '−': '-', '–': '-',
  '×': '*', '·': '*', '∗': '*', '÷': '/', '≤': '<=', '≥': '>=', '≠': '!=',
  '²': '^2', '³': '^3', '　': ' ',
};

/** 把键盘上常见的全角 / 数学符号统一成解析器可识别的写法（π、√、中文字母保留）。 */
export function normalizeFormulaSource(source: string): string {
  let out = '';
  for (const ch of source) {
    if (ch >= '０' && ch <= '９') { out += String.fromCharCode(ch.charCodeAt(0) - 0xfee0); continue; }
    out += REPLACEMENTS[ch] ?? ch;
  }
  return out;
}

function numberAt(source: string, start: number): string {
  const match = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(start));
  return match ? match[0] : '';
}

/** 词法分析：把自然书写表达式切分为 token，供递归下降解析器使用。 */
export function tokenizeSource(source: string): Token[] {
  const input = normalizeFormulaSource(source);
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    if (ch >= '0' && ch <= '9' || (ch === '.' && /\d/.test(input[i + 1] || ''))) {
      const raw = numberAt(input, i);
      tokens.push({ type: 'number', text: raw, value: Number(raw), position: i });
      i += raw.length;
      continue;
    }
    if (IDENT_START.test(ch)) {
      let j = i + 1;
      while (j < input.length && IDENT_PART.test(input[j])) j += 1;
      tokens.push({ type: 'ident', text: input.slice(i, j), position: i });
      i = j;
      continue;
    }
    if (ch === '√') { tokens.push({ type: 'sqrt', text: ch, position: i }); i += 1; continue; }
    if (ch === '(') { tokens.push({ type: 'lparen', text: ch, position: i }); i += 1; continue; }
    if (ch === ')') { tokens.push({ type: 'rparen', text: ch, position: i }); i += 1; continue; }
    if (ch === ',') { tokens.push({ type: 'comma', text: ch, position: i }); i += 1; continue; }
    const two = input.slice(i, i + 2);
    if (['<=', '>=', '==', '!=', '&&', '||'].includes(two)) {
      tokens.push({ type: 'operator', text: two, position: i });
      i += 2;
      continue;
    }
    if ('+-*/%^<>!'.includes(ch)) {
      tokens.push({ type: 'operator', text: ch, position: i });
      i += 1;
      continue;
    }
    if (ch === '=') {
      tokens.push({ type: 'operator', text: '==', position: i });
      i += 1;
      continue;
    }
    throw new FormulaError(`无法识别的字符「${ch}」`, i);
  }
  tokens.push({ type: 'eof', text: '', position: input.length });
  return tokens;
}

const PRECEDENCE: Partial<Record<BinaryOperator, number>> = {
  '||': 1, '&&': 2,
  '==': 3, '!=': 3, '<': 3, '<=': 3, '>': 3, '>=': 3,
  '+': 4, '-': 4,
  '*': 5, '/': 5, '%': 5,
  '^': 7,
};

class Parser {
  private index = 0;

  constructor(private readonly tokens: Token[]) {}

  private peek(): Token { return this.tokens[this.index]; }
  private next(): Token { return this.tokens[this.index++]; }
  private isOperator(text: string): boolean {
    const token = this.peek();
    return token.type === 'operator' && token.text === text;
  }

  parse(): ExprNode {
    if (this.peek().type === 'eof') throw new FormulaError('公式不能为空');
    const expr = this.parseOr();
    const rest = this.peek();
    if (rest.type !== 'eof') throw new FormulaError(`多余的内容「${rest.text}」`, rest.position);
    return expr;
  }

  private parseOr(): ExprNode {
    let left = this.parseAnd();
    while (this.isOperator('||')) {
      this.next();
      left = { kind: 'binary', operator: '||', left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): ExprNode {
    let left = this.parseComparison();
    while (this.isOperator('&&')) {
      this.next();
      left = { kind: 'binary', operator: '&&', left, right: this.parseComparison() };
    }
    return left;
  }

  private parseComparison(): ExprNode {
    let left = this.parseAdditive();
    while (true) {
      const token = this.peek();
      if (token.type !== 'operator') break;
      const op = token.text as BinaryOperator;
      if ((PRECEDENCE[op] ?? 0) !== 3) break;
      this.next();
      left = { kind: 'binary', operator: op, left, right: this.parseAdditive() };
    }
    return left;
  }

  private parseAdditive(): ExprNode {
    let left = this.parseMultiplicative();
    while (true) {
      const token = this.peek();
      if (token.type !== 'operator' || (token.text !== '+' && token.text !== '-')) break;
      this.next();
      left = { kind: 'binary', operator: token.text as BinaryOperator, left, right: this.parseMultiplicative() };
    }
    return left;
  }

  private startsPrimary(token: Token): boolean {
    return token.type === 'number' || token.type === 'ident' || token.type === 'lparen' || token.type === 'sqrt';
  }

  private parseMultiplicative(): ExprNode {
    let left = this.parseUnary();
    while (true) {
      const token = this.peek();
      if (token.type === 'operator' && ['*', '/', '%'].includes(token.text)) {
        this.next();
        left = { kind: 'binary', operator: token.text as BinaryOperator, left, right: this.parseUnary() };
        continue;
      }
      // 隐式乘法：2π、3(x+1)、(a+b)(c+d)、2√9
      if (this.startsPrimary(token)) {
        left = { kind: 'binary', operator: '*', left, right: this.parseUnary() };
        continue;
      }
      break;
    }
    return left;
  }

  private parseUnary(): ExprNode {
    const token = this.peek();
    if (token.type === 'operator' && ['-', '+', '!'].includes(token.text)) {
      this.next();
      return { kind: 'unary', operator: token.text as UnaryOperator, operand: this.parseUnary() };
    }
    if (token.type === 'sqrt') {
      this.next();
      return { kind: 'unary', operator: 'sqrt', operand: this.parseUnary() };
    }
    return this.parsePower();
  }

  private parsePower(): ExprNode {
    const base = this.parsePrimary();
    if (this.isOperator('^')) {
      this.next();
      return { kind: 'binary', operator: '^', left: base, right: this.parseUnary() };
    }
    return base;
  }

  private parsePrimary(): ExprNode {
    const token = this.next();
    if (token.type === 'number') return { kind: 'number', value: token.value ?? 0 };
    if (token.type === 'lparen') {
      const inner = this.parseOr();
      const close = this.next();
      if (close.type !== 'rparen') throw new FormulaError('缺少右括号 ")"', close.position);
      return inner;
    }
    if (token.type === 'sqrt') {
      return { kind: 'unary', operator: 'sqrt', operand: this.parseUnary() };
    }
    if (token.type === 'ident') {
      if (this.peek().type === 'lparen') {
        const spec = FUNCTIONS[token.text];
        if (!spec) throw new FormulaError(`未知函数「${token.text}」`, token.position);
        this.next();
        const args: ExprNode[] = [];
        if (this.peek().type !== 'rparen') {
          while (true) {
            args.push(this.parseOr());
            if (this.peek().type === 'comma') { this.next(); continue; }
            break;
          }
        }
        const close = this.next();
        if (close.type !== 'rparen') throw new FormulaError(`函数「${token.text}」缺少右括号 ")"`, close.position);
        if (args.length < spec.minArgs || args.length > spec.maxArgs) {
          const arity = spec.minArgs === spec.maxArgs ? `${spec.minArgs}` : `${spec.minArgs}~${spec.maxArgs}`;
          throw new FormulaError(`函数「${token.text}」需要 ${arity} 个参数，收到 ${args.length} 个`, token.position);
        }
        return { kind: 'call', name: token.text, args };
      }
      return { kind: 'variable', name: token.text };
    }
    if (token.type === 'eof') throw new FormulaError('公式不完整，缺少运算数', token.position);
    throw new FormulaError(`此处不应出现「${token.text}」`, token.position);
  }
}

/** 解析自然书写表达式为 AST；出错时抛出带中文说明的 FormulaError。 */
export function parseFormula(source: string): ExprNode {
  return new Parser(tokenizeSource(source)).parse();
}

export function isConstantName(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(CONSTANTS, name);
}
