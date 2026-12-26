export type UnaryOperator = '-' | '+' | '!' | 'sqrt';

export type BinaryOperator =
  | '+' | '-' | '*' | '/' | '%' | '^'
  | '<' | '<=' | '>' | '>=' | '==' | '!='
  | '&&' | '||';

export type ExprNode =
  | { kind: 'number'; value: number }
  | { kind: 'variable'; name: string }
  | { kind: 'unary'; operator: UnaryOperator; operand: ExprNode }
  | { kind: 'binary'; operator: BinaryOperator; left: ExprNode; right: ExprNode }
  | { kind: 'call'; name: string; args: ExprNode[] };

/** 自然书写公式的语法 / 求值错误（message 直接面向用户，中文可读）。 */
export class FormulaError extends Error {
  constructor(message: string, public readonly position?: number) {
    super(message);
    this.name = 'FormulaError';
  }
}
