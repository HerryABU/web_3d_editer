import { ExpressionError, type Token } from './tokenizer.ts';

export const mathFunctions = new Set([
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2',
  'sinh', 'cosh', 'tanh', 'sqrt', 'cbrt', 'abs', 'log', 'ln', 'log10', 'log2',
  'exp', 'floor', 'ceil', 'round', 'trunc', 'sign', 'min', 'max', 'pow', 'hypot',
]);

export const blockedIdentifiers = new Set([
  'eval', 'Function', 'window', 'document', 'globalThis', 'process', 'require',
  'import', 'constructor', 'prototype', '__proto__', 'this', 'new', 'return',
  'class', 'delete', 'typeof', 'void', 'algebrite', 'Algebrite',
]);

export type Ast =
  | { kind: 'number'; value: string }
  | { kind: 'ident'; name: string }
  | { kind: 'unary'; op: string; operand: Ast }
  | { kind: 'binary'; op: string; left: Ast; right: Ast }
  | { kind: 'call'; name: string; args: Ast[] };

export class ExpressionParser {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  private peek(): Token { return this.tokens[this.pos]; }
  private next(): Token { return this.tokens[this.pos++]; }
  private expect(op: string): void {
    const token = this.next();
    if (token.kind !== 'op' || token.value !== op) {
      throw new ExpressionError(`Expected "${op}" in expression`);
    }
  }

  parse(): Ast {
    const ast = this.parseAdd();
    if (this.peek().kind !== 'eof') throw new ExpressionError('Unexpected trailing tokens in expression');
    return ast;
  }

  private parseAdd(): Ast {
    let left = this.parseMul();
    while (this.peek().kind === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.next().value;
      left = { kind: 'binary', op, left, right: this.parseMul() };
    }
    return left;
  }

  private parseMul(): Ast {
    let left = this.parsePower();
    while (this.peek().kind === 'op' && (this.peek().value === '*' || this.peek().value === '/')) {
      const op = this.next().value;
      left = { kind: 'binary', op, left, right: this.parsePower() };
    }
    return left;
  }

  private parsePower(): Ast {
    const left = this.parseUnary();
    if (this.peek().kind === 'op' && this.peek().value === '^') {
      this.next();
      return { kind: 'binary', op: '^', left, right: this.parsePower() };
    }
    return left;
  }

  private parseUnary(): Ast {
    if (this.peek().kind === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.next().value;
      return { kind: 'unary', op, operand: this.parseUnary() };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Ast {
    const token = this.next();
    if (token.kind === 'number') return { kind: 'number', value: token.value };
    if (token.kind === 'ident') {
      if (blockedIdentifiers.has(token.value)) {
        throw new ExpressionError(`Identifier "${token.value}" is not allowed in expressions`);
      }
      if (this.peek().kind === 'op' && this.peek().value === '(') {
        if (!mathFunctions.has(token.value)) throw new ExpressionError(`Unknown function "${token.value}"`);
        this.expect('(');
        const args: Ast[] = [];
        if (!(this.peek().kind === 'op' && this.peek().value === ')')) {
          args.push(this.parseAdd());
          while (this.peek().kind === 'op' && this.peek().value === ',') {
            this.next();
            args.push(this.parseAdd());
          }
        }
        this.expect(')');
        return { kind: 'call', name: token.value, args };
      }
      return { kind: 'ident', name: token.value };
    }
    if (token.kind === 'op' && token.value === '(') {
      const inner = this.parseAdd();
      this.expect(')');
      return inner;
    }
    throw new ExpressionError('Unexpected end or token in expression');
  }
}
