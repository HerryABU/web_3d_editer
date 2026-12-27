/**
 * 手写/拼接 HTML 中常见「属性引号未闭合」，浏览器规范解析器会把后续整段吞进属性值。
 * 这里在 WHATWG 解析前做一次轻量词法修复：仅当引号在换行前仍未闭合时，
 * 在该行最后一个 '>' 前补上匹配引号，使后续标签（含 script/style）能被正确 AST 化。
 * 对合法 HTML（含跨行属性、含 '>' 的引号值）不做任何改动。
 */
export function recoverBrokenAttributeQuotes(source: string): { html: string; insertAt: number[] } {
  let out = '';
  let cursor = 0;
  const insertAt: number[] = [];
  const len = source.length;
  const isRaw = (name: string) => /^(script|style|textarea|title|xmp|iframe|noembed|noframes|plaintext)$/i.test(name);

  while (cursor < len) {
    const lt = source.indexOf('<', cursor);
    if (lt < 0) { out += source.slice(cursor); break; }
    out += source.slice(cursor, lt);
    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      const stop = end < 0 ? len : end + 3;
      out += source.slice(lt, stop);
      cursor = stop;
      continue;
    }
    let j = lt + 1;
    if (source[j] === '/') j += 1;
    const nameStart = j;
    while (j < len && /[A-Za-z0-9:_-]/.test(source[j])) j += 1;
    const name = source.slice(nameStart, j).toLowerCase();
    if (!name) { out += '<'; cursor = lt + 1; continue; }

    let quote: string | null = null;
    let quoteStart = -1;
    let k = j;
    let lineBreak = -1;
    let firstGtBeforeBreak = -1;
    let tagEnd = -1;
    while (k < len) {
      const ch = source[k];
      if (quote) {
        if (ch === '\r' || ch === '\n') { lineBreak = k; break; }
        if (ch === '>' && firstGtBeforeBreak < 0) firstGtBeforeBreak = k;
        if (ch === quote) { quote = null; quoteStart = -1; }
      } else if (ch === '"' || ch === "'") {
        quote = ch;
        quoteStart = k;
      } else if (ch === '>') {
        if (firstGtBeforeBreak < 0) firstGtBeforeBreak = k;
        tagEnd = k;
        break;
      } else if (ch === '<') {
        tagEnd = k;
        break;
      }
      k += 1;
    }
    if (lineBreak >= 0 && quote && firstGtBeforeBreak > quoteStart) {
      const repaired = source.slice(lt, firstGtBeforeBreak) + quote + source.slice(firstGtBeforeBreak, lineBreak);
      out += repaired;
      insertAt.push(firstGtBeforeBreak);
      cursor = lineBreak;
      continue;
    }
    const stop = tagEnd >= 0 ? tagEnd + 1 : len;
    out += source.slice(lt, stop);
    if (isRaw(name) && tagEnd >= 0 && !/\/>\s*$/.test(source.slice(lt, stop))) {
      const close = source.toLowerCase().indexOf(`</${name}`, stop);
      const closeEnd = close < 0 ? len : (source.indexOf('>', close) + 1 || len);
      out += source.slice(stop, closeEnd);
      cursor = closeEnd;
    } else {
      cursor = stop;
    }
  }
  return { html: out, insertAt };
}
