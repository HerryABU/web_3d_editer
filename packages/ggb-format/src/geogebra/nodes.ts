import { compactAttrs, xmlNode, type XmlNode } from '../xml/xml-node.ts';

/** GeoGebra XML 的基础节点构造器（元素 / 命令 / 表达式与常用样式子节点）。 */

export function expressionNode(label: string, exp: string, type?: string): XmlNode {
  return xmlNode('expression', compactAttrs({ label, exp, type }));
}

export function commandNode(name: string, input: Record<string, string>, output: Record<string, string>): XmlNode {
  return xmlNode('command', { name }, [
    xmlNode('input', input),
    xmlNode('output', output),
  ]);
}

export function elementNode(type: string, label: string, children: XmlNode[]): XmlNode {
  return xmlNode('element', { type, label }, children);
}

export function showNode(object = true, label = false): XmlNode {
  return xmlNode('show', { object: String(object), label: String(label) });
}

export function colorNode(r: number, g: number, b: number, alpha = 0): XmlNode {
  return xmlNode('objColor', {
    r: String(Math.round(r)),
    g: String(Math.round(g)),
    b: String(Math.round(b)),
    alpha: String(alpha),
  });
}

export function layerNode(value = 0): XmlNode {
  return xmlNode('layer', { val: String(value) });
}

export function labelModeNode(value = 0): XmlNode {
  return xmlNode('labelMode', { val: String(value) });
}

export function lineStyleNode(thickness = 2, type = 0): XmlNode {
  return xmlNode('lineStyle', { thickness: String(thickness), type: String(type) });
}

export function fontNode(size = 0, style = 0): XmlNode {
  return xmlNode('font', { serif: 'false', size: String(size), style: String(style) });
}

export function boolValueNode(name: string, value: boolean): XmlNode {
  return xmlNode(name, { val: String(value) });
}

export function doubleValueNode(name: string, value: number): XmlNode {
  return xmlNode(name, { val: formatNumber(value) });
}

export function coordsNode(coords: { x: number; y: number; z?: number; w?: number }): XmlNode {
  return xmlNode('coords', compactAttrs({
    x: formatNumber(coords.x),
    y: formatNumber(coords.y),
    z: coords.z === undefined ? undefined : formatNumber(coords.z),
    w: coords.w === undefined ? undefined : formatNumber(coords.w),
  }));
}

/** 保留 12 位有效数字并移除 -0 / 浮点误差尾巴。 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) < 1e-12) return '0';
  return String(Number(value.toPrecision(12)));
}
