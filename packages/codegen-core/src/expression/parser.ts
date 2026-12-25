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
    let token = this.peek();
    while (token.kind === 'op' && (token.value === '+' || token.value === '-')) {
      const op = this.next();
      left = { kind: 'binary', op: op.kind === 'op' ? op.value : '+', left, right: this.parseMul() };
      token = this.peek();
    }
    return left;
  }

  private parseMul(): Ast {
    let left = this.parsePower();
    let token = this.peek();
    while (token.kind === 'op' && (token.value === '*' || token.value === '/')) {
      const op = this.next();
      left = { kind: 'binary', op: op.kind === 'op' ? op.value : '*', left, right: this.parsePower() };
      token = this.peek();
    }
    return left;
  }

  private parsePower(): Ast {
    const left = this.parseUnary();
    const token = this.peek();
    if (token.kind === 'op' && token.value === '^') {
      this.next();
      return { kind: 'binary', op: '^', left, right: this.parsePower() };
    }
    return left;
  }

  private parseUnary(): Ast {
    const token = this.peek();
    if (token.kind === 'op' && (token.value === '+' || token.value === '-')) {
      this.next();
      return { kind: 'unary', op: token.value, operand: this.parseUnary() };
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
      const nextToken = this.peek();
      if (nextToken.kind === 'op' && nextToken.value === '(') {
        if (!mathFunctions.has(token.value)) throw new ExpressionError(`Unknown function "${token.value}"`);
        this.expect('(');
        const args: Ast[] = [];
        const closeToken = this.peek();
        if (!(closeToken.kind === 'op' && closeToken.value === ')')) {
          args.push(this.parseAdd());
          let comma = this.peek();
          while (comma.kind === 'op' && comma.value === ',') {
            this.next();
            args.push(this.parseAdd());
            comma = this.peek();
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
