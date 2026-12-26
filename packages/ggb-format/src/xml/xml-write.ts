import type { XmlNode } from './xml-node.ts';

/** 文本节点转义（& < >；保留中文与换行）。 */
export function escapeXmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 属性值转义（& < > " 以及换行 / 制表符用字符引用保留）。 */
export function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\n/g, '&#10;')
    .replace(/\r/g, '&#13;')
    .replace(/\t/g, '&#9;');
}

function serializeAttrs(attrs: Record<string, string>): string {
  const entries = Object.entries(attrs);
  if (!entries.length) return '';
  return ` ${entries.map(([key, value]) => `${key}="${escapeXmlAttr(value)}"`).join(' ')}`;
}

function serializeNode(node: XmlNode, depth: number, indent: string): string {
  const pad = indent.repeat(depth);
  const open = `<${node.name}${serializeAttrs(node.attrs)}`;
  if (!node.children.length) {
    if (!node.text) return `${pad}${open}/>`;
    return `${pad}${open}>${escapeXmlText(node.text)}</${node.name}>`;
  }
  const inner = node.children.map((child) => serializeNode(child, depth + 1, indent)).join('\n');
  return `${pad}${open}>\n${inner}\n${pad}</${node.name}>`;
}

/** 美化输出 XmlNode 树（固定两空格缩进，换行与 git 仓库一致用 \n）。 */
export function formatXmlNode(node: XmlNode, indent = '  '): string {
  return serializeNode(node, 0, indent);
}

/** 在根节点前拼接 XML 声明（与 GeoGebra 保存的文件一致）。 */
export function withXmlDeclaration(node: XmlNode, indent = '  '): string {
  return `<?xml version="1.0" encoding="utf-8"?>\n${formatXmlNode(node, indent)}`;
}
