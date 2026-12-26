import { analyzeFormula, collectAstVariables, formatNumber } from './analyze.ts';
import { FormulaError } from './ast.ts';
import { evaluateAst } from './evaluator.ts';
import { parseFormula } from './lexer.ts';

export interface TemplateResult {
  text: string;
  errors: string[];
  variables: string[];
}

/** 提取文本中 {表达式} 占位符里的表达式片段。 */
export function templateExpressions(template: string): string[] {
  const found: string[] = [];
  const pattern = /\{([^{}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(template))) {
    if (match[1].trim()) found.push(match[1].trim());
  }
  return found;
}

/** 收集动态文本模板中引用到的全部变量。 */
export function collectTemplateVariables(template: string): string[] {
  const out: string[] = [];
  for (const expr of templateExpressions(template)) {
    try {
      collectAstVariables(parseFormula(expr), out);
    } catch {
      // 未输入完整的表达式在编辑过程中忽略
    }
  }
  return out;
}

/** 格式化任意公式值（数值或布尔）用于动态文本插值。 */
export function formatFormulaValue(value: number | boolean, precision = 4): string {
  if (typeof value === 'boolean') return value ? '是' : '否';
  return formatNumber(value, precision);
}

/** 把文本里的 {表达式} 用当前变量作用域求值并替换；错误片段原样保留并在 errors 中说明。 */
export function renderTemplate(
  template: string,
  scope: Record<string, number | undefined> = {},
  precision = 4,
): TemplateResult {
  const errors: string[] = [];
  const variables: string[] = [];
  const text = template.replace(/\{([^{}]+)\}/g, (whole, rawExpr: string) => {
    const expr = rawExpr.trim();
    if (!expr) return whole;
    try {
      const ast = parseFormula(expr);
      for (const name of collectAstVariables(ast)) if (!variables.includes(name)) variables.push(name);
      const value = evaluateAst(ast, scope);
      return formatFormulaValue(value, precision);
    } catch (error) {
      const message = error instanceof FormulaError ? error.message : String(error);
      errors.push(`{${expr}}：${message}`);
      return whole;
    }
  });
  return { text, errors, variables };
}

export function renderTemplateText(
  template: string,
  scope: Record<string, number | undefined> = {},
  precision = 4,
): string {
  return renderTemplate(template, scope, precision).text;
}

export interface StateTextCaseLike {
  label?: string;
  when?: string;
  text: string;
}

export interface StateTextResult {
  /** 命中的状态下标；没有状态时为 -1 */
  index: number;
  text: string;
  errors: string[];
}

/**
 * 文本状态机输出：按顺序求值各状态的条件，第一个成立的状态输出其文本；
 * 无条件的状态作为默认回退（多条时取第一条），全部不成立且没有回退时取第一个状态。
 */
export function evaluateStateText(
  cases: readonly StateTextCaseLike[],
  scope: Record<string, number | undefined> = {},
  precision = 4,
): StateTextResult {
  if (!cases.length) return { index: -1, text: '', errors: ['还没有配置状态'] };
  const errors: string[] = [];
  let fallback = -1;
  let selected = -1;
  for (let i = 0; i < cases.length; i += 1) {
    const condition = (cases[i].when || '').trim();
    if (!condition) {
      if (fallback < 0) fallback = i;
      continue;
    }
    try {
      const value = evaluateAst(parseFormula(condition), scope);
      const truthy = typeof value === 'boolean' ? value : value !== 0;
      if (truthy) { selected = i; break; }
    } catch (error) {
      const message = error instanceof FormulaError ? error.message : String(error);
      errors.push(`条件「${condition}」：${message}`);
    }
  }
  const index = selected >= 0 ? selected : fallback >= 0 ? fallback : 0;
  const rendered = renderTemplate(cases[index].text, scope, precision);
  return { index, text: rendered.text, errors: [...errors, ...rendered.errors] };
}

/** 文本状态机块求值结果的类型守卫辅助：返回命中状态与最终文本。 */
export function evaluateNamedStateText<T extends StateTextCaseLike & { label: string }>(
  cases: readonly T[],
  scope: Record<string, number | undefined> = {},
  precision = 4,
): StateTextResult & { label: string } {
  const result = evaluateStateText(cases, scope, precision);
  return { ...result, label: result.index >= 0 ? cases[result.index].label : '' };
}

/** 公式变量列表（用于在没有语法错误的表达式上收集变量）。 */
export function expressionSummary(source: string, precision = 4) {
  return analyzeFormula(source, {}, precision);
}
