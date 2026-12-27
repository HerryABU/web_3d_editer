import type { HtmlDocument, HtmlTag } from '../types.ts';

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

function rootTag(): HtmlTag {
  return { name: '#document', attrs: {}, children: [], text: '', selfClosing: false, start: 0, end: 0 };
}

/** 容错解析标签属性：支持双引号 / 单引号 / 无引号 / 布尔属性 / 畸形引号。 */
export function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let i = 0;
  while (i < raw.length) {
    while (i < raw.length && /[\s/]/.test(raw[i])) i += 1;
    if (i >= raw.length) break;
    const nameStart = i;
    while (i < raw.length && !/[\s=/>]/.test(raw[i])) i += 1;
    const name = raw.slice(nameStart, i).toLowerCase();
    if (!name) { i += 1; continue; }
    while (i < raw.length && /\s/.test(raw[i])) i += 1;
    if (raw[i] !== '=') { attrs[name] = ''; continue; }
    i += 1;
    while (i < raw.length && /\s/.test(raw[i])) i += 1;
    const quote = raw[i] === '"' || raw[i] === "'" ? raw[i] : null;
    if (quote) i += 1;
    const valueStart = i;
    if (quote) {
      while (i < raw.length && raw[i] !== quote) i += 1;
      attrs[name] = raw.slice(valueStart, i).replace(/&amp;/g, '&').replace(/&quot;/g, '"');
      if (i < raw.length) i += 1;
    } else {
      while (i < raw.length && !/[\s>]/.test(raw[i])) i += 1;
      attrs[name] = raw.slice(valueStart, i).replace(/&amp;/g, '&');
    }
  }
  return attrs;
}

/**
 * 鲁棒 HTML 扫描：永不抛错，容忍未闭合标签、错位闭合、畸形属性、注释、DOCTYPE、BOM 与 CRLF。
 * 采用显式栈恢复，适合源码视图、SPA 步骤抽取与编译产物分析。
 */
export function parseHtml(source: string): HtmlDocument {
  const html = source.replace(/^\uFEFF/, '');
  const root = rootTag();
  const stack: HtmlTag[] = [root];
  const all: HtmlTag[] = [];
  const diagnostics: string[] = [];
  let i = 0;

  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) {
      stack[stack.length - 1].text += html.slice(i);
      break;
    }
    if (lt > i) stack[stack.length - 1].text += html.slice(i, lt);

    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      if (end < 0) { diagnostics.push('HTML 注释未闭合'); break; }
      i = end + 3;
      continue;
    }
    if (html.startsWith('<![CDATA[', lt)) {
      const end = html.indexOf(']]>', lt + 9);
      if (end < 0) { diagnostics.push('CDATA 未闭合'); break; }
      stack[stack.length - 1].text += html.slice(lt + 9, end);
      i = end + 3;
      continue;
    }
    if (html.startsWith('<!', lt) || html.startsWith('<?', lt)) {
      const end = html.indexOf('>', lt + 2);
      i = end < 0 ? html.length : end + 1;
      continue;
    }

    let j = lt + 1;
    const isClosing = html[j] === '/';
    if (isClosing) j += 1;
    const nameStart = j;
    while (j < html.length && /[A-Za-z0-9:_-]/.test(html[j])) j += 1;
    const name = html.slice(nameStart, j).toLowerCase();

    // 找出与属性引号无关的 '>' 作为标签结束
    let quote: string | null = null;
    let end = -1;
    for (let k = j; k < html.length; k += 1) {
      const ch = html[k];
      if (quote) {
        if (ch === '\n') {
          // 属性引号跨行未闭合：按当前位置恢复，避免吞掉后续标签
          quote = null;
          end = k;
          diagnostics.push(`第 ${lineAt(html, lt)} 行：属性引号未闭合`);
          break;
        }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        end = k;
        break;
      } else if (ch === '<') {
        // 残缺标签：按当前位置结束，避免吞掉后续正常标签
        end = k;
        diagnostics.push(`第 ${lineAt(html, lt)} 行：标签 <${name || '?'}> 缺少 >`);
        break;
      }
    }
    if (end < 0) {
      diagnostics.push(`第 ${lineAt(html, lt)} 行：标签 <${name || '?'}> 未闭合`);
      break;
    }

    const rawAttrs = html.slice(j, end);
    if (isClosing) {
      if (!name) { i = end + 1; continue; }
      const matchIndex = findMatchingOpen(stack, name);
      if (matchIndex >= 0) stack.length = matchIndex;
      else diagnostics.push(`第 ${lineAt(html, lt)} 行：多余的闭合标签 </${name}>`);
      i = end + 1;
      continue;
    }
    if (!name) {
      stack[stack.length - 1].text += html.slice(lt, end + 1);
      i = end + 1;
      continue;
    }

    const selfClosing = /\/\s*$/.test(rawAttrs) || VOID_TAGS.has(name);
    const tag: HtmlTag = {
      name, attrs: parseAttributes(rawAttrs), children: [], text: '', selfClosing, start: lt, end: end + 1,
    };
    stack[stack.length - 1].children.push(tag);
    all.push(tag);
    if (!selfClosing) stack.push(tag);
    i = end + 1;
  }

  while (stack.length > 1) {
    const unclosed = stack.pop()!;
    diagnostics.push(`标签 <${unclosed.name}> 未闭合`);
  }
  return {
    root,
    tags: all,
    scripts: all.filter((tag) => tag.name === 'script'),
    styles: all.filter((tag) => tag.name === 'style'),
    links: all.filter((tag) => tag.name === 'link'),
    steps: all.filter((tag) => tag.attrs['data-spa-step'] !== undefined),
    diagnostics,
  };
}

function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset; i += 1) if (text[i] === '\n') line += 1;
  return line;
}

function findMatchingOpen(stack: HtmlTag[], name: string): number {
  for (let i = stack.length - 1; i >= 1; i -= 1) {
    if (stack[i].name === name) return i;
  }
  return -1;
}

export function findTags(doc: HtmlDocument, name: string): HtmlTag[] {
  return doc.tags.filter((tag) => tag.name === name);
}

export function tagAttr(tag: HtmlTag, name: string): string | undefined {
  return tag.attrs[name];
}
