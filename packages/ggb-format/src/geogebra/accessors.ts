import { xmlBoolAttr, xmlChild, xmlNumberAttr } from '../xml/xml-node.ts';
import { parseQuadricMatrix, type QuadricMatrix } from '../geometry/quadric.ts';
import type { GgbElement } from './model.ts';

export interface ElementCoords {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface ElementColor {
  r: number;
  g: number;
  b: number;
  alpha: number;
}

export interface SliderInfo {
  min: number;
  max: number;
  width?: number;
}

/** 读取 <coords x y z w>（缺失分量按 0，w 缺省为 1）。 */
export function elementCoords(element: GgbElement): ElementCoords | null {
  const node = xmlChild(element.node, 'coords');
  if (!node) return null;
  const x = xmlNumberAttr(node, 'x');
  const y = xmlNumberAttr(node, 'y');
  if (x === undefined || y === undefined) return null;
  return { x, y, z: xmlNumberAttr(node, 'z') ?? 0, w: xmlNumberAttr(node, 'w') ?? 1 };
}

/** 读取 2D 点的非齐次坐标。 */
export function elementPoint2d(element: GgbElement): [number, number] | null {
  const coords = elementCoords(element);
  if (!coords || coords.w === 0) return null;
  return [coords.x / coords.w, coords.y / coords.w];
}

/** 读取 3D 点的非齐次坐标。 */
export function elementPoint3d(element: GgbElement): [number, number, number] | null {
  const coords = elementCoords(element);
  if (!coords || coords.w === 0) return null;
  return [coords.x / coords.w, coords.y / coords.w, coords.z / coords.w];
}

/** 读取 3D quadric 的 10 个矩阵系数（按 A0..A9）。 */
export function elementQuadricMatrix(element: GgbElement): QuadricMatrix | null {
  const node = xmlChild(element.node, 'matrix');
  if (!node) return null;
  return parseQuadricMatrix(node.attrs);
}

/** 读取 2D conic 的 6 个系数（A0..A5）。 */
export function elementConicMatrix(element: GgbElement): number[] | null {
  const node = xmlChild(element.node, 'matrix');
  if (!node) return null;
  return ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].map((key) => {
    const parsed = Number(node.attrs[key] ?? '0');
    return Number.isFinite(parsed) ? parsed : 0;
  });
}

/** 读取数值元素 <value val>（numeric / angle 等）。 */
export function elementNumberValue(element: GgbElement): number | null {
  const raw = xmlChild(element.node, 'value')?.attrs.val;
  if (raw === undefined) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function elementColor(element: GgbElement): ElementColor | null {
  const node = xmlChild(element.node, 'objColor');
  if (!node) return null;
  const r = xmlNumberAttr(node, 'r');
  const g = xmlNumberAttr(node, 'g');
  const b = xmlNumberAttr(node, 'b');
  if (r === undefined || g === undefined || b === undefined) return null;
  return { r, g, b, alpha: xmlNumberAttr(node, 'alpha') ?? 0 };
}

/** 对象是否在视图中显示（<show object="true">；缺省视为可见）。 */
export function elementShown(element: GgbElement): boolean {
  const show = xmlChild(element.node, 'show');
  if (!show) return true;
  const object = xmlBoolAttr(show, 'object');
  return object === undefined ? true : object;
}

/** 是否为构造辅助对象（auxiliary=true，通常不显示在代数区 / 绘图区）。 */
export function elementAuxiliary(element: GgbElement): boolean {
  const node = xmlChild(element.node, 'auxiliary');
  return node ? xmlBoolAttr(node, 'val') === true : false;
}

export function elementFixed(element: GgbElement): boolean {
  const node = xmlChild(element.node, 'fixed');
  return node ? xmlBoolAttr(node, 'val') === true : false;
}

export function elementSlider(element: GgbElement): SliderInfo | null {
  const node = xmlChild(element.node, 'slider');
  if (!node) return null;
  const min = xmlNumberAttr(node, 'min');
  const max = xmlNumberAttr(node, 'max');
  if (min === undefined || max === undefined) return null;
  return { min, max, width: xmlNumberAttr(node, 'width') };
}

/** 读取文本标签偏移 / 起始点属性（startPoint x y z）。 */
export function elementStartPoint(element: GgbElement): [number, number, number] | null {
  const node = xmlChild(element.node, 'startPoint');
  if (!node) return null;
  const x = xmlNumberAttr(node, 'x');
  const y = xmlNumberAttr(node, 'y');
  if (x === undefined || y === undefined) return null;
  return [x, y, xmlNumberAttr(node, 'z') ?? 1];
}
