/** 极简 XML DOM 节点：属性 + 子节点 + 文本（够解析 geogebra.xml 与序列化构造）。 */
export interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

export interface XmlChildInput {
  node: XmlNode;
  text?: never;
}

export type XmlChild = XmlNode | string;

/** 构造节点；字符串子项拼接为节点文本，XmlNode 子项进入 children。 */
export function xmlNode(name: string, attrs: Record<string, string> = {}, children: XmlChild[] = []): XmlNode {
  const childNodes: XmlNode[] = [];
  let text = '';
  for (const child of children) {
    if (typeof child === 'string') text += child;
    else childNodes.push(child);
  }
  return { name, attrs, children: childNodes, text };
}

/** 丢弃 undefined 的属性值，统一转字符串。 */
export function compactAttrs(attrs: Record<string, string | number | boolean | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined) out[key] = String(value);
  }
  return out;
}

export function xmlAttr(node: XmlNode | undefined, name: string): string | undefined {
  if (!node) return undefined;
  return Object.prototype.hasOwnProperty.call(node.attrs, name) ? node.attrs[name] : undefined;
}

export function xmlChild(node: XmlNode, name: string): XmlNode | undefined {
  return node.children.find((child) => child.name === name);
}

export function xmlChildren(node: XmlNode, name: string): XmlNode[] {
  return node.children.filter((child) => child.name === name);
}

export function xmlNumberAttr(node: XmlNode, name: string): number | undefined {
  const raw = xmlAttr(node, name);
  if (raw === undefined) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

export function xmlBoolAttr(node: XmlNode, name: string): boolean | undefined {
  const raw = xmlAttr(node, name);
  if (raw === undefined) return undefined;
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  return undefined;
}

/** 读取子节点上的数值属性（例如 coords/@x、matrix/@A0）。 */
export function xmlChildNumber(node: XmlNode, childName: string, attr: string): number | undefined {
  const child = xmlChild(node, childName);
  return child ? xmlNumberAttr(child, attr) : undefined;
}

/** 读取子节点上的字符串属性（例如 value/@val、show/@object）。 */
export function xmlChildAttr(node: XmlNode, childName: string, attr: string): string | undefined {
  const child = xmlChild(node, childName);
  return child ? xmlAttr(child, attr) : undefined;
}
