import type { XmlNode } from '../xml/xml-node.ts';

/** geogebra.xml 中的一个对象元素（保留原始节点便于读取样式 / 坐标 / 矩阵）。 */
export interface GgbElement {
  type: string;
  label: string;
  node: XmlNode;
}

/** GeoGebra 命令：输入 / 输出都是 a0..aN → 标签或字面量。 */
export interface GgbCommand {
  name: string;
  input: Record<string, string>;
  output: Record<string, string>;
}

/** 自由对象的定义表达式（如 `"文本"`、`(1, 2, 3)`、`2*x+1`）。 */
export interface GgbExpression {
  label: string;
  exp: string;
  type?: string;
}

export type GgbItem =
  | { kind: 'element'; element: GgbElement }
  | { kind: 'command'; command: GgbCommand }
  | { kind: 'expression'; expression: GgbExpression };

export interface GgbScriptSettings {
  language?: string;
  disabled?: boolean;
  blocked?: boolean;
}

export interface GgbDocument {
  format: string;
  version: string;
  app: string;
  id?: string;
  title: string;
  author: string;
  date: string;
  uses3D: boolean;
  /** <scripting> 节点设置（可选） */
  scripting?: GgbScriptSettings;
  /** 按 geogebra.xml 中 construction 的子节点顺序保存，写出时原样还原顺序 */
  items: GgbItem[];
}

export function elementsOf(doc: GgbDocument): GgbElement[] {
  return doc.items.filter((item): item is { kind: 'element'; element: GgbElement } => item.kind === 'element').map((item) => item.element);
}

export function commandsOf(doc: GgbDocument): GgbCommand[] {
  return doc.items.filter((item): item is { kind: 'command'; command: GgbCommand } => item.kind === 'command').map((item) => item.command);
}

export function expressionsOf(doc: GgbDocument): GgbExpression[] {
  return doc.items.filter((item): item is { kind: 'expression'; expression: GgbExpression } => item.kind === 'expression').map((item) => item.expression);
}
