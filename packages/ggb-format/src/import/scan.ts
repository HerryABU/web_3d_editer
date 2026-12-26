import {
  elementAuxiliary, elementConicMatrix, elementNumberValue, elementPoint2d, elementPoint3d,
  elementQuadricMatrix, elementShown, elementSlider,
} from '../geogebra/accessors.ts';
import { commandsOf, elementsOf, expressionsOf, type GgbCommand, type GgbDocument, type GgbElement, type GgbExpression } from '../geogebra/model.ts';
import { conicEquationText, sphereFromQuadric } from '../geometry/quadric.ts';

export interface ScannedNumeric {
  label: string;
  value: number;
  slider: boolean;
  min?: number;
  max?: number;
}

export interface ScannedFunction {
  label: string;
  expression: string;
}

export interface ScannedText {
  label: string;
  text: string;
}

export interface ScannedGeometry {
  label: string;
  type: string;
  description: string;
}

export interface GgbScan {
  totalElements: number;
  countsByType: Record<string, number>;
  numerics: ScannedNumeric[];
  functions: ScannedFunction[];
  texts: ScannedText[];
  geometry: ScannedGeometry[];
  sphereCount: number;
  point3dCount: number;
  polyhedronCount: number;
}

const TYPE_LABELS: Record<string, string> = {
  point: '点', point3d: '空间点', segment: '线段', segment3d: '空间线段', line: '直线', line3d: '空间直线',
  ray: '射线', vector: '向量', vector3d: '空间向量', polygon: '多边形', polygon3d: '空间多边形',
  conic: '圆锥曲线', conic3d: '空间曲线', conicpart: '圆弧', quadric: '二次曲面', quadriclimited: '曲面体',
  quadricpart: '曲面片', polyhedron: '多面体', plane: '平面', plane3d: '空间平面', angle: '角',
  numeric: '数值', function: '函数', functionnvar: '多元函数', text: '文本', inlinetext: '内联文本',
  boolean: '布尔值', button: '按钮', list: '列表', image: '图片', locus: '轨迹',
  curvecartesian: '曲线', curvecartesian3d: '空间曲线', surfacecartesian3d: '曲面', net: '展开图',
  implicitpoly: '隐式曲线', inequality: '不等式', formula: '公式', symbolic: '符号值',
};

/** 会出现在导入摘要列表中的几何 / 代数对象类型。 */
const SUMMARY_TYPES = new Set([
  'point', 'point3d', 'segment', 'segment3d', 'line', 'line3d', 'ray', 'vector', 'vector3d',
  'polygon', 'polygon3d', 'conic', 'conic3d', 'conicpart', 'angle', 'boolean', 'button', 'list',
  'curvecartesian', 'curvecartesian3d', 'surfacecartesian3d', 'implicitpoly', 'locus', 'inequality',
  'plane3d', 'quadric', 'quadriclimited', 'quadricpart', 'polyhedron', 'net', 'image',
]);

export function ggbTypeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type;
}

/** GeoGebra 文本表达式形如 `"GeoGebra Rocks!"`，去掉外层引号并还原常见转义。 */
export function decodeGgbTextExpression(exp: string): string {
  const trimmed = exp.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\(["\\nrt])/g, (_whole, ch: string) => {
      if (ch === 'n') return '\n';
      if (ch === 'r') return '\r';
      if (ch === 't') return '\t';
      return ch;
    });
  }
  return exp;
}

function formatPoint(point: number[]): string {
  return `(${point.map((value) => Number(value.toFixed(4))).join(', ')})`;
}

/** 为单个元素生成可读描述（表达式 / 坐标 / 圆方程 / 命令调用），用于导入后的页面摘要。 */
export function describeGgbElement(
  element: GgbElement,
  expressions: Map<string, GgbExpression>,
  commandByOutput: Map<string, GgbCommand>,
): string {
  const expression = expressions.get(element.label);
  if (expression && expression.exp) return expression.exp;
  if (element.type === 'point') {
    const point = elementPoint2d(element);
    if (point) return formatPoint(point);
  }
  if (element.type === 'point3d') {
    const point = elementPoint3d(element);
    if (point) return formatPoint(point);
  }
  if (element.type === 'conic') {
    const matrix = elementConicMatrix(element);
    const equation = matrix ? conicEquationText(matrix) : null;
    if (equation) return equation;
  }
  const command = commandByOutput.get(element.label);
  if (command) return `${command.name}[${Object.values(command.input).join(', ')}]`;
  return '';
}

/**
 * 扫描整个 GeoGebra 构造，归类数值变量 / 函数 / 文本 / 几何对象，供导入映射使用。
 * 不修改文档，输出纯数据。
 */
export function scanGgbDocument(doc: GgbDocument): GgbScan {
  const elements = elementsOf(doc);
  const commands = commandsOf(doc);
  const expressions = new Map<string, GgbExpression>();
  for (const expression of expressionsOf(doc)) expressions.set(expression.label, expression);
  const commandByOutput = new Map<string, GgbCommand>();
  for (const command of commands) {
    for (const label of Object.values(command.output)) {
      if (label && !commandByOutput.has(label)) commandByOutput.set(label, command);
    }
  }

  const countsByType: Record<string, number> = {};
  const numerics: ScannedNumeric[] = [];
  const functions: ScannedFunction[] = [];
  const texts: ScannedText[] = [];
  const geometry: ScannedGeometry[] = [];
  let sphereCount = 0;
  let point3dCount = 0;
  let polyhedronCount = 0;

  for (const element of elements) {
    countsByType[element.type] = (countsByType[element.type] ?? 0) + 1;
    const visible = elementShown(element) && !elementAuxiliary(element);

    if (element.type === 'numeric') {
      const value = elementNumberValue(element);
      if (value !== null) {
        const slider = elementSlider(element);
        numerics.push({ label: element.label, value, slider: Boolean(slider), min: slider?.min, max: slider?.max });
      }
      continue;
    }
    if (element.type === 'function' || element.type === 'functionnvar') {
      const exp = expressions.get(element.label)?.exp;
      const description = exp || `${element.label} = ${describeGgbElement(element, expressions, commandByOutput)}`;
      if (description) functions.push({ label: element.label, expression: description });
      continue;
    }
    if (element.type === 'text' || element.type === 'inlinetext') {
      const exp = expressions.get(element.label)?.exp;
      const text = exp !== undefined ? decodeGgbTextExpression(exp) : '';
      if (text.trim()) texts.push({ label: element.label, text });
      continue;
    }

    if (visible && element.type === 'quadric' && elementQuadricMatrix(element) && sphereFromQuadric(elementQuadricMatrix(element)!)) {
      sphereCount += 1;
    }
    if (visible && element.type === 'point3d') point3dCount += 1;
    if (visible && element.type === 'polyhedron') polyhedronCount += 1;
    if (visible && SUMMARY_TYPES.has(element.type)) {
      geometry.push({ label: element.label, type: element.type, description: describeGgbElement(element, expressions, commandByOutput) });
    }
  }

  return { totalElements: elements.length, countsByType, numerics, functions, texts, geometry, sphereCount, point3dCount, polyhedronCount };
}
