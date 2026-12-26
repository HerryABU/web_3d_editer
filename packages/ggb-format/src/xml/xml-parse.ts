import { xmlNode, type XmlNode } from './xml-node.ts';

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
};

/** 解码 XML 实体（命名实体 + 十进制 / 十六进制字符引用）。 */
export function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (whole, body: string) => {
    if (body[0] === '#') {
      const codePoint = body[1] === 'x' || body[1] === 'X'
        ? Number.parseInt(body.slice(2), 16)
        : Number.parseInt(body.slice(1), 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : whole;
    }
    return NAMED_ENTITIES[body] ?? whole;
  });
}

function parseAttributes(source: string, tagName: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let i = 0;
  while (i < source.length) {
    while (i < source.length && /\s/.test(source[i])) i += 1;
    if (i >= source.length) break;
    const nameStart = i;
    while (i < source.length && !/[\s=/>]/.test(source[i])) i += 1;
    const name = source.slice(nameStart, i);
    if (!name) throw new Error(`XML 标签 <${tagName}> 属性解析失败`);
    while (i < source.length && /\s/.test(source[i])) i += 1;
    if (source[i] !== '=') throw new Error(`XML 标签 <${tagName}> 的属性 ${name} 缺少 =`);
    i += 1;
    while (i < source.length && /\s/.test(source[i])) i += 1;
    const quote = source[i];
    if (quote !== '"' && quote !== "'") throw new Error(`XML 标签 <${tagName}> 的属性 ${name} 缺少引号`);
    i += 1;
    const valueStart = i;
    while (i < source.length && source[i] !== quote) i += 1;
    if (i >= source.length) throw new Error(`XML 标签 <${tagName}> 的属性 ${name} 引号未闭合`);
    attrs[name] = decodeXmlEntities(source.slice(valueStart, i));
    i += 1;
  }
  return attrs;
}

/** 找到不被引号包裹的 `>`（否则属性值中的 `>` 会提前截断标签）。 */
function findTagEnd(source: string, start: number): number {
  let quote = '';
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

/**
 * 解析 XML 文本为 XmlNode 树。支持声明 / 注释 / DOCTYPE / CDATA / 实体，
 * 拒绝缺闭合或多根节点；用于读取 GeoGebra 的 geogebra.xml。
 */
export function parseXml(source: string): XmlNode {
  const text = source.replace(/^\uFEFF/, '');
  const stack: XmlNode[] = [];
  let root: XmlNode | null = null;
  let i = 0;

  const appendText = (raw: string) => {
    if (!raw || !stack.length) return;
    stack[stack.length - 1].text += decodeXmlEntities(raw);
  };

  while (i < text.length) {
    const lt = text.indexOf('<', i);
    if (lt < 0) {
      appendText(text.slice(i));
      break;
    }
    if (lt > i) appendText(text.slice(i, lt));
    if (text.startsWith('<!--', lt)) {
      const end = text.indexOf('-->', lt + 4);
      if (end < 0) throw new Error('XML 注释未闭合');
      i = end + 3;
      continue;
    }
    if (text.startsWith('<![CDATA[', lt)) {
      const end = text.indexOf(']]>', lt + 9);
      if (end < 0) throw new Error('XML CDATA 未闭合');
      if (stack.length) stack[stack.length - 1].text += text.slice(lt + 9, end);
      i = end + 3;
      continue;
    }
    if (text.startsWith('<?', lt)) {
      const end = text.indexOf('?>', lt + 2);
      if (end < 0) throw new Error('XML 处理指令未闭合');
      i = end + 2;
      continue;
    }
    if (text.startsWith('<!', lt)) {
      const end = findTagEnd(text, lt + 2);
      if (end < 0) throw new Error('XML DOCTYPE 未闭合');
      i = end + 1;
      continue;
    }
    const end = findTagEnd(text, lt + 1);
    if (end < 0) throw new Error('XML 标签未闭合');
    const raw = text.slice(lt + 1, end).trim();
    i = end + 1;
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim();
      const open = stack.pop();
      if (!open || open.name !== name) {
        throw new Error(`XML 结束标签 </${name}> 与开始标签 <${open ? open.name : '无'}> 不匹配`);
      }
      continue;
    }
    const selfClosing = raw.endsWith('/');
    const body = selfClosing ? raw.slice(0, -1).trim() : raw;
    const nameMatch = /^([^\s/>]+)/.exec(body);
    if (!nameMatch) throw new Error('XML 标签缺少名称');
    const name = nameMatch[1];
    const attrs = parseAttributes(body.slice(name.length), name);
    const node = xmlNode(name, attrs);
    if (stack.length) stack[stack.length - 1].children.push(node);
    else if (root) throw new Error('XML 存在多个根节点');
    else root = node;
    if (!selfClosing) stack.push(node);
  }

  if (stack.length) throw new Error(`XML 标签 <${stack[stack.length - 1].name}> 未闭合`);
  if (!root) throw new Error('XML 内容为空');
  return root;
}
