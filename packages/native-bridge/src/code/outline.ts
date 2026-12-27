import { TOKEN_KIND } from './types.ts';

export interface CodeSymbolItem {
  name: string;
  detail?: string;
  kind: 'tag' | 'function' | 'class' | 'variable' | 'import' | 'export' | 'rule' | 'property' | 'doctype';
  start: number;
  end: number;
  selectionStart: number;
  selectionEnd: number;
  children: CodeSymbolItem[];
}

/** 二分查找第一个 end > pos 的 token 下标（token 按 start 升序排列且互不重叠）。 */
export function lowerBoundTokenEnd(tokens: Uint32Array, pos: number): number {
  let lo = 0, hi = tokens.length / 4;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (tokens[mid * 4 + 1] <= pos) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * 从 Rust 词法 token 与 tagPairs 直接构建 HTML 大纲树（VS Code Outline 风格），
 * 无需构建完整 DOM，适合超大第三方 HTML 即时生成符号树。
 */
export function buildHtmlSymbolOutline(
  source: string,
  tokens: Uint32Array,
  tagPairs: Uint32Array,
  maxSymbols = 5000,
): CodeSymbolItem[] {
  const roots: CodeSymbolItem[] = [];
  const stack: Array<{ start: number; end: number; item: CodeSymbolItem }> = [];
  let budget = maxSymbols;

  for (let p = 0; p + 3 < tagPairs.length && budget > 0; p += 4) {
    const openStart = tagPairs[p];
    const openEnd = tagPairs[p + 1];
    const closeStart = tagPairs[p + 2];
    const closeEnd = tagPairs[p + 3];
    const fullEnd = closeStart > 0 ? closeEnd : openEnd;

    let tagName = '';
    let idVal = '';
    const classes: string[] = [];
    let pendingAttr = '';
    let i = lowerBoundTokenEnd(tokens, openStart);
    for (; i * 4 < tokens.length; i += 1) {
      const tStart = tokens[i * 4], tEnd = tokens[i * 4 + 1];
      if (tStart >= openEnd) break;
      const kind = tokens[i * 4 + 2] & 0xffff;
      if (kind === TOKEN_KIND.TAG && !tagName) {
        tagName = source.slice(tStart, tEnd).toLowerCase();
      } else if (kind === TOKEN_KIND.ATTR_NAME) {
        pendingAttr = source.slice(tStart, tEnd).toLowerCase();
      } else if ((kind === TOKEN_KIND.STRING || kind === TOKEN_KIND.ATTR_VALUE) && pendingAttr) {
        let val = source.slice(tStart, tEnd);
        if (kind === TOKEN_KIND.STRING && val.length >= 2) val = val.slice(1, -1);
        if (pendingAttr === 'id' && !idVal) idVal = val;
        else if (pendingAttr === 'class' && classes.length < 3) {
          for (const cls of val.trim().split(/\s+/)) {
            if (cls && classes.length < 3) classes.push(cls);
          }
        }
        pendingAttr = '';
      }
    }
    if (!tagName) continue;
    let detail = '';
    if (idVal) detail += `#${idVal}`;
    if (classes.length) detail += `.${classes.join('.')}`;
    const item: CodeSymbolItem = {
      name: tagName,
      detail: detail || undefined,
      kind: 'tag',
      start: openStart,
      end: fullEnd,
      selectionStart: openStart,
      selectionEnd: openEnd,
      children: [],
    };
    budget -= 1;
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      if (openStart >= top.start && fullEnd <= top.end) break;
      stack.pop();
    }
    if (stack.length > 0) stack[stack.length - 1].item.children.push(item);
    else roots.push(item);
    if (closeStart > 0 && fullEnd > openEnd) stack.push({ start: openStart, end: fullEnd, item });
  }
  return roots;
}

function attachInterval(rootList: CodeSymbolItem[], stack: Array<{ start: number; end: number; item: CodeSymbolItem }>, item: CodeSymbolItem): void {
  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    if (item.start >= top.start && item.end <= top.end) break;
    stack.pop();
  }
  if (stack.length > 0) stack[stack.length - 1].item.children.push(item);
  else rootList.push(item);
  if (item.end > item.selectionEnd) stack.push({ start: item.start, end: item.end, item });
}

/** 在已按 openU16 升序排列的 brackets 中查找指定位置的开括号对应闭合末端。 */
export function findBracketClose(brackets: Uint32Array, openPos: number): number | null {
  let lo = 0, hi = brackets.length / 4;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (brackets[mid * 4] < openPos) lo = mid + 1;
    else hi = mid;
  }
  if (lo * 4 < brackets.length && brackets[lo * 4] === openPos) return brackets[lo * 4 + 1] + 1;
  return null;
}

/** JS / TS 声明符号大纲：直接由 Rust Token 流识别 function/class/const/let/var/import，支持任意 TS 语法与残缺代码。 */
export function buildJsSymbolOutline(
  source: string,
  tokens: Uint32Array,
  brackets: Uint32Array,
  maxSymbols = 4000,
): CodeSymbolItem[] {
  const roots: CodeSymbolItem[] = [];
  const stack: Array<{ start: number; end: number; item: CodeSymbolItem }> = [];
  const n = tokens.length / 4;
  const nextCode = (idx: number): number => {
    let k = idx + 1;
    while (k < n && (tokens[k * 4 + 2] & 0xffff) === TOKEN_KIND.COMMENT) k += 1;
    return k < n ? k : -1;
  };
  const wordOf = (idx: number) => source.slice(tokens[idx * 4], tokens[idx * 4 + 1]);
  const isNameToken = (tk: number) => tk === TOKEN_KIND.VARIABLE || tk === TOKEN_KIND.FUNCTION
    || tk === TOKEN_KIND.TYPE || tk === TOKEN_KIND.CLASS;

  for (let i = 0; i < n && roots.length < maxSymbols; i += 1) {
    const kind = tokens[i * 4 + 2] & 0xffff;
    if (kind !== TOKEN_KIND.KEYWORD) continue;
    const word = wordOf(i);
    const start = tokens[i * 4];
    if (word === 'function' || word === 'class') {
      let j = nextCode(i);
      if (word === 'function' && j >= 0 && source[tokens[j * 4]] === '*') j = nextCode(j);
      if (j < 0 || !isNameToken(tokens[j * 4 + 2] & 0xffff)) continue;
      let braceIdx = nextCode(j);
      while (braceIdx >= 0 && source[tokens[braceIdx * 4]] !== '{') braceIdx = nextCode(braceIdx);
      const end = braceIdx >= 0 && source[tokens[braceIdx * 4]] === '{'
        ? findBracketClose(brackets, tokens[braceIdx * 4]) ?? tokens[braceIdx * 4 + 1]
        : tokens[j * 4 + 1];
      attachInterval(roots, stack, {
        name: wordOf(j),
        detail: word,
        kind: word === 'class' ? 'class' : 'function',
        start,
        end,
        selectionStart: tokens[j * 4],
        selectionEnd: tokens[j * 4 + 1],
        children: [],
      });
      i = j;
    } else if (word === 'const' || word === 'let' || word === 'var') {
      const j = nextCode(i);
      if (j < 0 || !isNameToken(tokens[j * 4 + 2] & 0xffff)) continue;
      const nl = source.indexOf('\n', tokens[j * 4 + 1]);
      const semi = source.indexOf(';', tokens[j * 4 + 1]);
      const bounds = [nl < 0 ? source.length : nl, semi < 0 ? source.length : semi + 1, tokens[j * 4 + 1] + 300].sort((a, b) => a - b);
      attachInterval(roots, stack, {
        name: wordOf(j),
        detail: word,
        kind: 'variable',
        start,
        end: bounds[0],
        selectionStart: tokens[j * 4],
        selectionEnd: tokens[j * 4 + 1],
        children: [],
      });
      i = j;
    } else if (word === 'import') {
      let k = nextCode(i);
      let detail = '';
      let end = tokens[i * 4 + 1];
      let steps = 0;
      while (k >= 0 && steps < 20) {
        const tEnd = tokens[k * 4 + 1];
        const txt = source.slice(tokens[k * 4], tEnd);
        end = tEnd;
        if ((tokens[k * 4 + 2] & 0xffff) === TOKEN_KIND.STRING) {
          detail = txt;
          break;
        }
        if (txt.includes(';')) break;
        k = nextCode(k);
        steps += 1;
      }
      attachInterval(roots, stack, {
        name: detail ? `import ${detail}` : 'import',
        detail: 'import',
        kind: 'import',
        start,
        end,
        selectionStart: start,
        selectionEnd: tokens[i * 4 + 1],
        children: [],
      });
      i = k >= 0 ? Math.max(i, k) : i;
    }
  }
  return roots;
}

/** CSS 规则大纲：按选择器 + `{` 配对块构建层级符号（支持 @media 嵌套）。 */
export function buildCssSymbolOutline(
  source: string,
  tokens: Uint32Array,
  brackets: Uint32Array,
  maxSymbols = 4000,
): CodeSymbolItem[] {
  const roots: CodeSymbolItem[] = [];
  const stack: Array<{ start: number; end: number; item: CodeSymbolItem }> = [];
  const n = tokens.length / 4;
  for (let i = 0; i < n && roots.length < maxSymbols; i += 1) {
    const kind = tokens[i * 4 + 2] & 0xffff;
    if (kind !== TOKEN_KIND.SELECTOR && kind !== TOKEN_KIND.CLASS && kind !== TOKEN_KIND.KEYWORD && kind !== TOKEN_KIND.PROPERTY) continue;
    // 回溯同一选择器片段起点（直到上一个 ; 或 { 或 }）
    let sIdx = i;
    while (sIdx > 0) {
      const prevKind = tokens[(sIdx - 1) * 4 + 2] & 0xffff;
      const prevText = source.slice(tokens[(sIdx - 1) * 4], tokens[(sIdx - 1) * 4 + 1]);
      if (prevKind === TOKEN_KIND.DELIMITER && (prevText === ';' || prevText === '{' || prevText === '}')) break;
      sIdx -= 1;
    }
    // 向后找紧邻的 '{'
    let openIdx = i;
    let partText = '';
    let foundBrace = -1;
    for (let k = sIdx; k < n; k += 1) {
      const tStart = tokens[k * 4], tEnd = tokens[k * 4 + 1];
      const tk = tokens[k * 4 + 2] & 0xffff;
      const txt = source.slice(tStart, tEnd);
      if (txt === '{') { foundBrace = k; break; }
      if (txt === '}' || txt === ';') break;
      if (tk === TOKEN_KIND.SELECTOR || tk === TOKEN_KIND.CLASS || tk === TOKEN_KIND.KEYWORD || tk === TOKEN_KIND.ATTR_VALUE || txt === ',' || txt === '>' || txt === ':') {
        if (partText && !/[>,:\s]$/.test(partText)) partText += ' ';
        partText += txt;
        openIdx = k;
      }
    }
    if (foundBrace < 0 || openIdx < sIdx) continue;
    if (openIdx !== i) continue;  // 只在本规则最后一段选择器 token 位置生成一次，避免重复
    const selEnd = tokens[openIdx * 4 + 1];
    const blockEnd = findBracketClose(brackets, tokens[foundBrace * 4]) ?? selEnd;
    const name = (partText || source.slice(tokens[sIdx * 4], selEnd)).trim();
    if (!name) continue;
    attachInterval(roots, stack, {
      name: name.length > 80 ? `${name.slice(0, 80)}…` : name,
      detail: 'rule',
      kind: kind === TOKEN_KIND.KEYWORD ? 'property' : 'rule',
      start: tokens[sIdx * 4],
      end: blockEnd,
      selectionStart: tokens[sIdx * 4],
      selectionEnd: selEnd,
      children: [],
    });
    i = openIdx;
  }
  return roots;
}
