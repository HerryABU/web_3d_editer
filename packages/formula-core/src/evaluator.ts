import type { ExprNode } from './ast.ts';
import { FormulaError } from './ast.ts';
import { CONSTANTS, FUNCTIONS } from './functions.ts';

export type FormulaValue = number | boolean;

function toNumber(value: FormulaValue, context: string): number {
  if (typeof value === 'boolean') throw new FormulaError(`${context}需要数值，但得到布尔值`);
  return value;
}

function toBoolean(value: FormulaValue): boolean {
  return typeof value === 'boolean' ? value : value !== 0;
}

/** 在变量作用域中求值 AST；返回数值或布尔值。 */
export function evaluateAst(node: ExprNode, scope: Record<string, number | undefined> = {}): FormulaValue {
  switch (node.kind) {
    case 'number':
      return node.value;
    case 'variable': {
      if (Object.prototype.hasOwnProperty.call(CONSTANTS, node.name)) return CONSTANTS[node.name];
      const value = scope[node.name];
      if (value === undefined || !Number.isFinite(value)) throw new FormulaError(`缺少变量「${node.name}」的数值`);
      return value;
    }
    case 'unary': {
      if (node.operator === 'sqrt') {
        const operand = toNumber(evaluateAst(node.operand, scope), '开方');
        if (operand < 0) throw new FormulaError('负数不能开平方');
        return Math.sqrt(operand);
      }
      if (node.operator === '!') return !toBoolean(evaluateAst(node.operand, scope));
      const operand = toNumber(evaluateAst(node.operand, scope), '正负号');
      return node.operator === '-' ? -operand : operand;
    }
    case 'binary': {
      if (node.operator === '&&') {
        return toBoolean(evaluateAst(node.left, scope)) && toBoolean(evaluateAst(node.right, scope));
      }
      if (node.operator === '||') {
        return toBoolean(evaluateAst(node.left, scope)) || toBoolean(evaluateAst(node.right, scope));
      }
      if (['<', '<=', '>', '>=', '==', '!='].includes(node.operator)) {
        const left = toNumber(evaluateAst(node.left, scope), '比较');
        const right = toNumber(evaluateAst(node.right, scope), '比较');
        switch (node.operator) {
          case '<': return left < right;
          case '<=': return left <= right;
          case '>': return left > right;
          case '>=': return left >= right;
          case '==': return left === right;
          default: return left !== right;
        }
      }
      const left = toNumber(evaluateAst(node.left, scope), '运算');
      const right = toNumber(evaluateAst(node.right, scope), '运算');
      let result: number;
      switch (node.operator) {
        case '+': result = left + right; break;
        case '-': result = left - right; break;
        case '*': result = left * right; break;
        case '/':
          if (right === 0) throw new FormulaError('除数不能为 0');
          result = left / right;
          break;
        case '%':
          if (right === 0) throw new FormulaError('取余的除数不能为 0');
          result = left % right;
          break;
        case '^': result = left ** right; break;
        default: throw new FormulaError(`不支持的运算符「${node.operator}」`);
      }
      if (!Number.isFinite(result)) throw new FormulaError('数学结果无定义（可能超出定义域或数值溢出）');
      return result;
    }
    case 'call': {
      const spec = FUNCTIONS[node.name];
      if (!spec) throw new FormulaError(`未知函数「${node.name}」`);
      const args = node.args.map((arg) => toNumber(evaluateAst(arg, scope), `函数「${node.name}」参数`));
      const result = spec.fn(...args);
      if (!Number.isFinite(result)) throw new FormulaError(`函数「${node.name}」的结果无定义`);
      return result;
    }
  }
}

/** 求值并要求结果是数值（布尔比较式不能直接当公式结果）。 */
export function evaluateNumber(node: ExprNode, scope: Record<string, number | undefined> = {}): number {
  const value = evaluateAst(node, scope);
  if (typeof value === 'boolean') throw new FormulaError('当前表达式是条件式，没有数值结果');
  return value;
}

/** 求值并要求结果是布尔条件（数值按 0/非 0 转换）。 */
export function evaluateCondition(node: ExprNode, scope: Record<string, number | undefined> = {}): boolean {
  return toBoolean(evaluateAst(node, scope));
}
