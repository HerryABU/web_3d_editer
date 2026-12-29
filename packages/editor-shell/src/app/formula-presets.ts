import { FORMULA_CATEGORY_LABELS, SYMBOL_FORMULA_CATALOG } from '@web3d/symbol-core';

export interface FormulaPreset {
  id: string;
  label: string;
  source: string;
  hint: string;
  /** 来自精确 AST 公式库的原始表达式（可选，供符号求解与三端内核生成使用） */
  symbolic?: string;
  category?: 'math' | 'physics' | 'chemistry';
}

/** PowerPoint 式「公式模板」：内置数学 / 物理 / 化学精确符号公式库，一键插入并可调变量。 */
const BASE_PRESETS: FormulaPreset[] = [
  { id: 'pythagorean', label: '勾股定理', source: '√(a^2 + b^2)', hint: '直角三角形斜边，含变量 a、b', symbolic: 'sqrt(a^2 + b^2)', category: 'math' },
  { id: 'circle-area', label: '圆的面积', source: 'π × r^2', hint: '半径 r', symbolic: 'pi * r^2', category: 'math' },
  { id: 'sphere-volume', label: '球的体积', source: '(4 / 3) × π × r^3', hint: '半径 r', symbolic: '(4 / 3) * pi * r^3', category: 'math' },
  { id: 'logarithm', label: '对数运算', source: 'log(100) + ln(e)', hint: '常用对数与自然对数' },
  { id: 'discriminant', label: '二次判别式', source: 'b^2 - 4 × a × c', hint: '方程 ax²+bx+c=0', symbolic: 'b^2 - 4*a*c', category: 'math' },
  { id: 'free-fall', label: '自由落体', source: '(1 / 2) × g × t^2', hint: '重力加速度 g、时间 t', symbolic: 'g * t^2 / 2', category: 'physics' },
  { id: 'sine-law', label: '正弦函数', source: 'A × sin(ω × t + φ)', hint: '振幅 A、角频率 ω、初相 φ' },
];

export const FORMULA_PRESETS: FormulaPreset[] = BASE_PRESETS;

/** 精确符号公式库（数学 / 物理 / 化学）对应的编辑器插入模板。 */
export const SYMBOL_FORMULA_PRESETS: FormulaPreset[] = SYMBOL_FORMULA_CATALOG.map((formula) => ({
  id: formula.id,
  label: `${FORMULA_CATEGORY_LABELS[formula.category]} · ${formula.label}`,
  source: formula.editorSource,
  hint: `${formula.hint} · ${formula.equation}`,
  symbolic: formula.expression,
  category: formula.category,
}));
