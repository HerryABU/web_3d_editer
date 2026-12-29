import { DOMParser } from '@xmldom/xmldom';

/** 与命名空间前缀无关的 OOXML 节点遍历辅助。 */
export function localName(node: Node | null | undefined): string {
  if (!node) return '';
  return (node as Element).localName || node.nodeName.split(':').pop() || '';
}

export function parseXml(text: string): Document {
  const errors: string[] = [];
  const parser = new DOMParser({
    errorHandler: {
      warning: () => {},
      error: (message: string) => errors.push(message),
      fatalError: (message: string) => errors.push(message),
    },
  });
  const doc = parser.parseFromString(text, 'text/xml');
  if (errors.length > 0) throw new Error(`OOXML 解析失败: ${errors[0]}`);
  return doc;
}

export function childrenByLocal(parent: Node | null | undefined, name: string): Element[] {
  if (!parent) return [];
  const out: Element[] = [];
  for (let node = parent.firstChild; node; node = node.nextSibling) {
    if (node.nodeType === 1 && localName(node) === name) out.push(node as Element);
  }
  return out;
}

export function firstByLocal(parent: Node | null | undefined, name: string): Element | null {
  if (!parent) return null;
  for (let node = parent.firstChild; node; node = node.nextSibling) {
    if (node.nodeType === 1 && localName(node) === name) return node as Element;
  }
  return null;
}

export function descendantsByLocal(parent: Node | null | undefined, name: string): Element[] {
  if (!parent) return [];
  const out: Element[] = [];
  const walk = (node: Node) => {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType !== 1) continue;
      if (localName(child) === name) out.push(child as Element);
      else walk(child);
    }
  };
  walk(parent);
  return out;
}

export function attr(element: Element | null | undefined, name: string): string {
  if (!element) return '';
  const direct = element.getAttribute(name);
  // xmldom 对带命名空间前缀的属性返回 "" 而不是 null，需继续按 localName 匹配
  if (direct !== null && direct !== '') return direct;
  for (let i = 0; i < element.attributes.length; i += 1) {
    const item = element.attributes.item(i);
    if (item && item.name.endsWith(`:${name}`)) return item.value;
  }
  return '';
}

export function textOf(element: Element | null | undefined): string {
  return element?.textContent || '';
}
