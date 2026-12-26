import type { ExprNode } from './ast.ts';
import { FormulaError } from './ast.ts';
import { evaluateNumber } from './evaluator.ts';
import { CONSTANTS } from './functions.ts';
import { renderLatex } from './latex.ts';
import { parseFormula } from './lexer.ts';

/** 收集 AST 中引用到的变量名（排除内置常量），按出现顺序去重。 */
export function collectAstVariables(node: ExprNode, out: string[] = []): string[] {
  switch (node.kind) {
    case 'variable':
      if (!Object.prototype.hasOwnProperty.call(CONSTANTS, node.name) && !out.includes(node.name)) out.push(node.name);
      return out;
    case 'unary':
      return collectAstVariables(node.operand, out);
    case 'binary':
      collectAstVariables(node.left, out);
      return collectAstVariables(node.right, out);
    case 'call':
      for (const arg of node.args) collectAstVariables(arg, out);
      return out;
    default:
      return out;
  }
}

export interface FormulaAnalysis {
  source: string;
  /** 标准 LaTeX；语法错误时为空字符串 */
  latex: string;
  variables: string[];
  syntaxError?: string;
  /** 数值结果；条件式或求值失败时为 undefined */
  value?: number;
  display?: string;
  valueError?: string;
}

/** 把数值格式化为友好字符串（默认最多 4 位小数，去掉尾随 0，处理 -0）。 */
export function formatNumber(value: number, precision = 4): string {
  if (!Number.isFinite(value)) return String(value);
  const digits = Math.max(0, Math.min(12, Math.trunc(precision)));
  const rounded = Number(value.toFixed(digits));
  if (Object.is(rounded, -0)) return '0';
  return String(rounded);
}

/** 统一入口：解析自然书写公式 → LaTeX + 变量列表 + 按作用域求值。 */
export function analyzeFormula(
  source: string,
  scope: Record<string, number | undefined> = {},
  precision = 4,
): FormulaAnalysis {
  const trimmed = source.trim();
  if (!trimmed) return { source, latex: '', variables: [], syntaxError: '公式不能为空' };
  let ast: ExprNode;
  try {
    ast = parseFormula(trimmed);
  } catch (error) {
    const message = error instanceof FormulaError ? error.message : String(error);
    return { source, latex: '', variables: [], syntaxError: message };
  }
  const variables = collectAstVariables(ast);
  const latex = renderLatex(ast);
  const missing = variables.filter((name) => typeof scope[name] !== 'number' || !Number.isFinite(scope[name]));
  if (missing.length) {
    return { source, latex, variables, valueError: `缺少变量：${missing.join('、')}` };
  }
  try {
    const value = evaluateNumber(ast, scope);
    return { source, latex, variables, value, display: formatNumber(value, precision) };
  } catch (error) {
    const message = error instanceof FormulaError ? error.message : String(error);
    return { source, latex, variables, valueError: message };
  }
}

/** 只转换 LaTeX（不要求变量有值）。返回空字符串表示语法错误。 */
export function sourceToLatex(source: string): string {
  return analyzeFormula(source).latex;
}

/** 收集一段公式源中的变量名；语法错误时返回空数组。 */
export function formulaVariables(source: string): string[] {
  try {
    return collectAstVariables(parseFormula(source));
  } catch {
    return [];
  }
}
