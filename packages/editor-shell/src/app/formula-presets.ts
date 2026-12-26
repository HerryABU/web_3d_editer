export interface FormulaPreset {
  id: string;
  label: string;
  source: string;
  hint: string;
}

/** PowerPoint 式「公式模板」：一键插入常用的自然书写公式，变量可在公式选项卡里调值。 */
export const FORMULA_PRESETS: FormulaPreset[] = [
  { id: 'pythagorean', label: '勾股定理', source: '√(a^2 + b^2)', hint: '直角三角形斜边，含变量 a、b' },
  { id: 'circle-area', label: '圆的面积', source: 'π × r^2', hint: '半径 r' },
  { id: 'sphere-volume', label: '球的体积', source: '(4 / 3) × π × r^3', hint: '半径 r' },
  { id: 'logarithm', label: '对数运算', source: 'log(100) + ln(e)', hint: '常用对数与自然对数' },
  { id: 'discriminant', label: '二次判别式', source: 'b^2 - 4 × a × c', hint: '方程 ax²+bx+c=0' },
  { id: 'free-fall', label: '自由落体', source: '(1 / 2) × g × t^2', hint: '重力加速度 g、时间 t' },
  { id: 'sine-law', label: '正弦函数', source: 'A × sin(ω × t + φ)', hint: '振幅 A、角频率 ω、初相 φ' },
];
