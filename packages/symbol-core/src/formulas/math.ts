import type { SymbolFormula } from './types.ts';

export const MATH_FORMULAS: SymbolFormula[] = [
  {
    id: 'math-pythagorean', label: '勾股定理', category: 'math',
    equation: 'c = sqrt(a^2 + b^2)', target: 'c', expression: 'sqrt(a^2 + b^2)',
    latex: 'c = \\sqrt{a^2 + b^2}',
    variables: [
      { name: 'a', symbol: 'a', unit: 'm', description: '直角边 a' },
      { name: 'b', symbol: 'b', unit: 'm', description: '直角边 b' },
    ],
    hint: '直角三角形斜边长度', editorSource: '√(a^2 + b^2)',
  },
  {
    id: 'math-quadratic-root', label: '一元二次求根', category: 'math',
    equation: 'x = (-b + sqrt(b^2 - 4*a*c)) / (2*a)', target: 'x',
    expression: '(-b + sqrt(b^2 - 4*a*c)) / (2*a)',
    latex: 'x = \\frac{-b + \\sqrt{b^2 - 4ac}}{2a}',
    variables: [
      { name: 'a', symbol: 'a', unit: '', description: '二次项系数' },
      { name: 'b', symbol: 'b', unit: '', description: '一次项系数' },
      { name: 'c', symbol: 'c', unit: '', description: '常数项' },
    ],
    hint: 'ax²+bx+c=0 的较大实根（Δ≥0）', editorSource: '(-b + √(b^2 - 4×a×c)) / (2×a)',
  },
  {
    id: 'math-circle-area', label: '圆面积', category: 'math',
    equation: 'A = pi * r^2', target: 'A', expression: 'pi * r^2',
    latex: 'A = \\pi r^2',
    variables: [{ name: 'r', symbol: 'r', unit: 'm', description: '半径' }],
    hint: '已知半径求圆面积', editorSource: 'π × r^2',
  },
  {
    id: 'math-sphere-volume', label: '球体积', category: 'math',
    equation: 'V = (4 / 3) * pi * r^3', target: 'V', expression: '(4 / 3) * pi * r^3',
    latex: 'V = \\frac{4}{3}\\pi r^3',
    variables: [{ name: 'r', symbol: 'r', unit: 'm', description: '半径' }],
    hint: '球体体积', editorSource: '(4 / 3) × π × r^3',
  },
  {
    id: 'math-cylinder-volume', label: '圆柱体积', category: 'math',
    equation: 'V = pi * r^2 * h', target: 'V', expression: 'pi * r^2 * h',
    latex: 'V = \\pi r^2 h',
    variables: [
      { name: 'r', symbol: 'r', unit: 'm', description: '底面半径' },
      { name: 'h', symbol: 'h', unit: 'm', description: '高' },
    ],
    hint: '圆柱体体积', editorSource: 'π × r^2 × h',
  },
  {
    id: 'math-arithmetic-series', label: '等差数列求和', category: 'math',
    equation: 'S = n * (a1 + an) / 2', target: 'S', expression: 'n * (a1 + an) / 2',
    latex: 'S_n = \\frac{n(a_1 + a_n)}{2}',
    variables: [
      { name: 'n', symbol: 'n', unit: '', description: '项数' },
      { name: 'a1', symbol: 'a_1', unit: '', description: '首项' },
      { name: 'an', symbol: 'a_n', unit: '', description: '末项' },
    ],
    hint: '等差数列前 n 项和', editorSource: 'n × (a1 + an) / 2',
  },
  {
    id: 'math-point-line-distance', label: '点到直线距离', category: 'math',
    equation: 'd = abs(A*x0 + B*y0 + C) / sqrt(A^2 + B^2)', target: 'd',
    expression: 'abs(A*x0 + B*y0 + C) / sqrt(A^2 + B^2)',
    latex: 'd = \\frac{|Ax_0 + By_0 + C|}{\\sqrt{A^2 + B^2}}',
    variables: [
      { name: 'A', symbol: 'A', unit: '', description: '直线系数 A' },
      { name: 'B', symbol: 'B', unit: '', description: '直线系数 B' },
      { name: 'C', symbol: 'C', unit: '', description: '直线常数 C' },
      { name: 'x0', symbol: 'x_0', unit: '', description: '点横坐标' },
      { name: 'y0', symbol: 'y_0', unit: '', description: '点纵坐标' },
    ],
    hint: '直线 Ax+By+C=0 到点 (x0,y0) 的距离', editorSource: 'abs(A×x0 + B×y0 + C) / √(A^2 + B^2)',
  },
  {
    id: 'math-gaussian', label: '正态分布密度', category: 'math',
    equation: 'f = exp(-(x - mu)^2 / (2 * sigma^2)) / (sigma * sqrt(2 * pi))', target: 'f',
    expression: 'exp(-(x - mu)^2 / (2 * sigma^2)) / (sigma * sqrt(2 * pi))',
    latex: 'f(x) = \\frac{1}{\\sigma\\sqrt{2\\pi}} e^{-\\frac{(x-\\mu)^2}{2\\sigma^2}}',
    variables: [
      { name: 'x', symbol: 'x', unit: '', description: '随机变量' },
      { name: 'mu', symbol: '\\mu', unit: '', description: '均值' },
      { name: 'sigma', symbol: '\\sigma', unit: '', description: '标准差' },
    ],
    hint: '高斯分布概率密度函数', editorSource: 'exp(-(x - mu)^2 / (2×sigma^2)) / (sigma×√(2×π))',
  },
];
