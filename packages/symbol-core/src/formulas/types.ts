export type FormulaCategory = 'math' | 'physics' | 'chemistry';

export interface FormulaVariable {
  name: string;
  symbol: string;
  unit: string;
  description: string;
}

/** 带精确符号表达式的学科公式：equation 为等式，expression 为求解目标表达式。 */
export interface SymbolFormula {
  id: string;
  label: string;
  category: FormulaCategory;
  equation: string;
  target: string;
  expression: string;
  latex: string;
  variables: FormulaVariable[];
  hint: string;
  /** 可直接插入编辑器的自然书写公式源码 */
  editorSource: string;
}
