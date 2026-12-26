import { xmlAttr, xmlBoolAttr, xmlChild, type XmlNode } from '../xml/xml-node.ts';
import { parseXml } from '../xml/xml-parse.ts';
import { commandsOf, elementsOf, type GgbCommand, type GgbDocument, type GgbElement, type GgbExpression, type GgbItem } from './model.ts';
function readLabelAttrs(node: XmlNode | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!node) return out;
  for (const [key, value] of Object.entries(node.attrs)) {
    if (/^a\d+$/.test(key)) out[key] = value;
  }
  return out;
}

/** 判断文档是否包含 3D 对象（用于决定内核 / 视图模板）。 */
export function detectUses3D(elements: GgbElement[], kernel?: XmlNode): boolean {
  if (kernel && xmlChild(kernel, 'uses3D')?.attrs.val === 'true') return true;
  return elements.some((element) => (
    element.type.endsWith('3d')
    || element.type === 'quadric'
    || element.type === 'quadriclimited'
    || element.type === 'quadricpart'
    || element.type === 'polyhedron'
    || element.type === 'net'
  ));
}

/**
 * 解析 geogebra.xml 文本为 GgbDocument。
 * 只要求存在 <geogebra> 与 <construction>；核心字段缺失时给默认值，便于兼容旧版本文件。
 */
export function parseGgbXml(xml: string): GgbDocument {
  const root = parseXml(xml);
  if (root.name !== 'geogebra') throw new Error('不是 GeoGebra 构造文件：缺少 <geogebra> 根节点');
  const construction = xmlChild(root, 'construction');
  if (!construction) throw new Error('GeoGebra 文件缺少 <construction> 节点');

  const items: GgbItem[] = [];
  const elements: GgbElement[] = [];
  for (const child of construction.children) {
    if (child.name === 'element') {
      const type = xmlAttr(child, 'type') || 'unknown';
      const label = xmlAttr(child, 'label') || '';
      const element: GgbElement = { type, label, node: child };
      elements.push(element);
      items.push({ kind: 'element', element });
    } else if (child.name === 'command') {
      const command: GgbCommand = {
        name: xmlAttr(child, 'name') || '',
        input: readLabelAttrs(xmlChild(child, 'input')),
        output: readLabelAttrs(xmlChild(child, 'output')),
      };
      if (command.name) items.push({ kind: 'command', command });
    } else if (child.name === 'expression') {
      const expression: GgbExpression = {
        label: xmlAttr(child, 'label') || '',
        exp: xmlAttr(child, 'exp') || '',
        type: xmlAttr(child, 'type'),
      };
      items.push({ kind: 'expression', expression });
    }
  }

  const kernel = xmlChild(root, 'kernel');
  const scriptingNode = xmlChild(root, 'scripting');
  const scripting = scriptingNode ? {
    ...(xmlAttr(scriptingNode, 'language') ? { language: xmlAttr(scriptingNode, 'language') } : {}),
    ...(xmlBoolAttr(scriptingNode, 'disabled') !== undefined ? { disabled: xmlBoolAttr(scriptingNode, 'disabled') } : {}),
    ...(xmlBoolAttr(scriptingNode, 'blocked') !== undefined ? { blocked: xmlBoolAttr(scriptingNode, 'blocked') } : {}),
  } : undefined;
  return {
    format: xmlAttr(root, 'format') || '5.0',
    version: xmlAttr(root, 'version') || '5.0.786.0',
    app: xmlAttr(root, 'app') || 'classic',
    id: xmlAttr(root, 'id'),
    title: xmlAttr(construction, 'title') || '',
    author: xmlAttr(construction, 'author') || '',
    date: xmlAttr(construction, 'date') || '',
    uses3D: detectUses3D(elements, kernel),
    ...(scripting ? { scripting } : {}),
    items,
  };
}

/** 供调用方按标签建立索引（同类标签冲突时后出现者覆盖）。 */
export function indexElements(doc: GgbDocument): Map<string, GgbElement> {
  const map = new Map<string, GgbElement>();
  for (const element of elementsOf(doc)) map.set(element.label, element);
  return map;
}

export function indexCommandsByOutput(doc: GgbDocument): Map<string, GgbCommand> {
  const map = new Map<string, GgbCommand>();
  for (const command of commandsOf(doc)) {
    for (const label of Object.values(command.output)) {
      if (label && !map.has(label)) map.set(label, command);
    }
  }
  return map;
}

export function indexExpressions(doc: GgbDocument): Map<string, GgbExpression> {
  const map = new Map<string, GgbExpression>();
  for (const item of doc.items) {
    if (item.kind === 'expression') map.set(item.expression.label, item.expression);
  }
  return map;
}
