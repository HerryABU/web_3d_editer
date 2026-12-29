import { validateExpr } from '@web3d/geo3d';
import { CHEMISTRY_FORMULAS } from './chemistry.ts';
import { MATH_FORMULAS } from './math.ts';
import { PHYSICS_FORMULAS } from './physics.ts';
import type { FormulaCategory, SymbolFormula } from './types.ts';

export const SYMBOL_FORMULA_CATALOG: readonly SymbolFormula[] = [
  ...MATH_FORMULAS,
  ...PHYSICS_FORMULAS,
  ...CHEMISTRY_FORMULAS,
];

export const FORMULA_CATEGORY_LABELS: Record<FormulaCategory, string> = {
  math: '数学',
  physics: '物理',
  chemistry: '化学',
};

export function findSymbolFormula(id: string): SymbolFormula | undefined {
  return SYMBOL_FORMULA_CATALOG.find((formula) => formula.id === id);
}

export function formulasByCategory(category: FormulaCategory): SymbolFormula[] {
  return SYMBOL_FORMULA_CATALOG.filter((formula) => formula.category === category);
}

/** 用精确 AST 校验公式库里每个表达式的合法性（变量必须全部声明）。 */
export function validateFormulaBank(): Array<{ id: string; error: string }> {
  const errors: Array<{ id: string; error: string }> = [];
  for (const formula of SYMBOL_FORMULA_CATALOG) {
    const allowed = formula.variables.map((entry) => entry.name);
    const result = validateExpr(formula.expression, allowed);
    if (!result.ok) errors.push({ id: formula.id, error: result.error || '未知错误' });
    if (!formula.equation.includes('=') || !formula.equation.includes(formula.target)) {
      errors.push({ id: formula.id, error: `等式 ${formula.equation} 未包含求解目标 ${formula.target}` });
    }
  }
  return errors;
}
