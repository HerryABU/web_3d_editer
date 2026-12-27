// HTML 容错解析后的「指出错误」聚合器（纯 TS，零 node 依赖，主进程内核与浏览器回退共用）。
// 数据来源：
//  1) parse5 onParseError 词法级 HTML5 规范错误（eof-in-tag / duplicate-attribute / 非法字符引用等）；
//  2) Rust 词法状态机产出的 tagPairs（closeStart=0 表示未闭合）与 unmatched（kind=3 多余闭合标签）——
//     因 parse5 对未闭合普通标签与交叉嵌套在容错模式下不回调 onParseError，必须由标签栈补齐。
// 注意：void 标签（<br> 等）、HTML5 可选闭合标签（<li>、<p> 等）、/> 自闭合写法不误报未闭合；
// <script>/<style> 字符串里的伪标签已由 Rust 状态机排除，不会在此重复出现。

export type HtmlProblemSeverity = 'error' | 'warning' | 'info';

export interface HtmlProblemItem {
  code: string;
  message: string;
  line: number;
  col: number;
  start: number;
  end: number;
  severity: HtmlProblemSeverity;
  source: string;
}

export interface HtmlProblemsReport {
  items: HtmlProblemItem[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
  truncated: boolean;
}

export interface Parse5DiagnosticLike {
  code: string;
  message: string;
  line: number;
  col: number;
  start?: number;
  end?: number;
  severity?: HtmlProblemSeverity;
}

export const HTML_VOID_TAG_SET: ReadonlySet<string> = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr',
]);

/** HTML5 规范允许省略结束标签的元素：被父标签/兄弟标签隐式闭合属合法语法，不报未闭合错误。 */
export const HTML_OPTIONAL_END_TAG_SET: ReadonlySet<string> = new Set([
  'html', 'head', 'body', 'p', 'li', 'dt', 'dd', 'rt', 'rp', 'optgroup', 'option',
  'colgroup', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th',
]);

/** parse5 全部 61 个 HTML5 tokenizer / 规范错误码的中文解释。 */
export const HTML_PARSE_ERROR_ZH: Record<string, string> = {
  'control-character-in-input-stream': '输入流包含不允许的控制字符（U+0000–U+0008 等）',
  'noncharacter-in-input-stream': '输入流包含 Unicode 非字符码点（如 U+FFFE）',
  'surrogate-in-input-stream': '输入流包含孤立的 UTF-16 代理项码元',
  'non-void-html-element-start-tag-with-trailing-solidus': '非空元素标签使用了自闭合斜杠“/>”，HTML5 会忽略该斜杠继续当作开始标签（如 <div/> 不会自闭合）',
  'end-tag-with-attributes': '闭合标签中携带了属性（HTML5 闭合标签不能写属性）',
  'end-tag-with-trailing-solidus': '闭合标签中多写了斜杠（如 </div/>）',
  'unexpected-solidus-in-tag': '标签中出现了意外的斜杠“/”位置',
  'unexpected-null-character': '标签或文本中出现意外的 NUL（\\0）空字符（已被容错替换或丢弃）',
  'unexpected-question-mark-instead-of-tag-name': '“<?”被当作标签名开始（HTML5 不支持 PHP/XML 处理指令语法，会当作注释容错）',
  'invalid-first-character-of-tag-name': '标签名首字符非法（“<”后紧跟数字、空格或其他非字母字符）',
  'unexpected-equals-sign-before-attribute-name': '属性名之前出现了意外的“=”号',
  'missing-end-tag-name': '“</”后面缺少闭合标签名',
  'unexpected-character-in-attribute-name': '属性名中包含意外字符（如引号、“<”或“=”未加空格分隔）',
  'unknown-named-character-reference': '未知的命名 HTML 实体引用（如 &foo; 不存在）',
  'missing-semicolon-after-character-reference': 'HTML 实体引用末尾缺少分号“;”',
  'unexpected-character-after-doctype-system-identifier': 'DOCTYPE 的 SYSTEM 标识符之后出现意外字符',
  'unexpected-character-in-unquoted-attribute-value': '未加引号的属性值中包含意外字符（引号、“<”、“=”或反引号）',
  'eof-before-tag-name': '文件末尾意外结束在“<”之后（标签名尚未写出）',
  'eof-in-tag': '文件末尾时标签尚未闭合（缺少“>”，常见于未闭合的引号或截断的 DOM）',
  'missing-attribute-value': '属性“=”后面缺少属性值（写成了 name= 后直接结束）',
  'missing-whitespace-between-attributes': '相邻两个属性之间缺少空格分隔',
  'missing-whitespace-after-doctype-public-keyword': 'DOCTYPE PUBLIC 关键字后缺少空格',
  'missing-whitespace-between-doctype-public-and-system-identifiers': 'DOCTYPE 的 PUBLIC 与 SYSTEM 标识符之间缺少空格',
  'missing-whitespace-after-doctype-system-keyword': 'DOCTYPE SYSTEM 关键字后缺少空格',
  'missing-quote-before-doctype-public-identifier': 'DOCTYPE PUBLIC 标识符前缺少引号',
  'missing-quote-before-doctype-system-identifier': 'DOCTYPE SYSTEM 标识符前缺少引号',
  'missing-doctype-public-identifier': 'DOCTYPE PUBLIC 后缺少标识符内容',
  'missing-doctype-system-identifier': 'DOCTYPE SYSTEM 后缺少标识符内容',
  'abrupt-doctype-public-identifier': 'DOCTYPE PUBLIC 标识符被意外终止（未闭合引号或提前出现“>”）',
  'abrupt-doctype-system-identifier': 'DOCTYPE SYSTEM 标识符被意外终止',
  'cdata-in-html-content': '在 HTML 内容中出现了 CDATA 段（<![CDATA[ ... ]]> 仅允许在 SVG/MathML 内使用）',
  'incorrectly-opened-comment': '注释开头格式不正确（应写作 <!--，疑似 <!- 或 <! 后接其他字符）',
  'eof-in-script-html-comment-like-text': '<script> 内部处于 HTML 注释样式文本（<!-- ... --）且文件提前结束',
  'eof-in-doctype': 'DOCTYPE 声明未写完即到达文件末尾',
  'nested-comment': 'HTML 注释内部嵌套了“<!--”（HTML 注释不能嵌套）',
  'abrupt-closing-of-empty-comment': '空注释被异常闭合（如 <!----!> 或 <!-->）',
  'eof-in-comment': 'HTML 注释未闭合即到达文件末尾（缺少 -->）',
  'incorrectly-closed-comment': 'HTML 注释闭合方式不正确（应写作 -->，疑似 --!>）',
  'eof-in-cdata': 'CDATA 段未闭合即到达文件末尾',
  'absence-of-digits-in-numeric-character-reference': '数值字符引用（&#...）中缺少数字',
  'null-character-reference': '数值字符引用指向 NUL 空字符（&#0;）',
  'surrogate-character-reference': '数值字符引用指向代理项码点（&#xD800; 等）',
  'character-reference-outside-unicode-range': '数值字符引用超出 Unicode 最大码点 U+10FFFF',
  'control-character-reference': '数值字符引用指向控制字符',
  'noncharacter-character-reference': '数值字符引用指向 Unicode 非字符码点',
  'missing-whitespace-before-doctype-name': '“<!DOCTYPE”与文档类型名之间缺少空格',
  'missing-doctype-name': 'DOCTYPE 声明缺少文档类型名称（如 <!DOCTYPE>）',
  'invalid-character-sequence-after-doctype-name': 'DOCTYPE 名称之后出现了非法字符序列',
  'duplicate-attribute': '同一标签上出现了重复的属性名（HTML5 解析时仅保留第一个值）',
  'non-conforming-doctype': 'DOCTYPE 声明不符合现代 HTML 标准写法（标准写法为 <!DOCTYPE html>）',
  'missing-doctype': '文档缺少 <!DOCTYPE html> 声明（浏览器可能进入怪异模式 Quirks Mode）',
  'misplaced-doctype': 'DOCTYPE 声明位置不正确（必须位于文档最顶部、<html> 之前）',
  'end-tag-without-matching-open-element': '闭合标签找不到与之匹配的开始标签',
  'closing-of-element-with-open-child-elements': '外层标签闭合时仍有子元素未闭合（交叉嵌套，HTML5 已做自动修复）',
  'disallowed-content-in-noscript-in-head': '<head> 内的 <noscript> 包含不允许的子元素',
  'open-elements-left-after-eof': '到达文件末尾时仍有元素保持打开状态未闭合',
  'abandoned-head-element-child': '<head> 的子元素出现在 <body> 之后被遗留忽略',
  'misplaced-start-tag-for-head-element': '<head> 标签位置不正确（重复或出现在 body 内容之后）',
  'nested-noscript-in-head': '<head> 中嵌套了不允许的 <noscript>',
  'eof-in-element-that-can-contain-only-text': '只能包含文本的元素（如 <title>、<style>、<textarea>、<script>）未闭合即到达文件末尾',
};

const ERROR_LEVEL_PARSE5_CODES = new Set([
  'eof-before-tag-name', 'eof-in-tag', 'eof-in-doctype', 'eof-in-comment', 'eof-in-cdata',
  'eof-in-script-html-comment-like-text', 'eof-in-element-that-can-contain-only-text',
  'abrupt-doctype-public-identifier', 'abrupt-doctype-system-identifier',
  'invalid-first-character-of-tag-name', 'unexpected-question-mark-instead-of-tag-name',
  'missing-end-tag-name', 'end-tag-without-matching-open-element',
  'closing-of-element-with-open-child-elements', 'open-elements-left-after-eof',
]);

export function describeHtmlParseError(code: string): string {
  const zh = HTML_PARSE_ERROR_ZH[code];
  return zh ? `${zh}（${code}）` : `HTML5 语法解析容错：${code}`;
}

export function severityForHtmlParseError(code: string): HtmlProblemSeverity {
  if (code === 'missing-doctype' || code === 'non-conforming-doctype' || code === 'duplicate-attribute'
    || code === 'non-void-html-element-start-tag-with-trailing-solidus' || code === 'end-tag-with-attributes'
    || code === 'end-tag-with-trailing-solidus' || code === 'unexpected-solidus-in-tag'
    || code.startsWith('missing-semicolon') || code.startsWith('unknown-named-character')
    || code.startsWith('character-reference') || code.startsWith('noncharacter') || code.startsWith('control-character')) {
    return 'warning';
  }
  return ERROR_LEVEL_PARSE5_CODES.has(code) ? 'error' : 'warning';
}

export function lineColFromLineStarts(lineStarts: Uint32Array, pos: number): { line: number; col: number } {
  let lo = 0;
  let hi = lineStarts.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lineStarts[mid] <= pos) lo = mid + 1;
    else hi = mid;
  }
  const line0 = Math.max(0, lo - 1);
  return { line: line0 + 1, col: pos - (lineStarts[line0] || 0) + 1 };
}

/** 汇总 HTML 解析错误（parse5 词法错误 + Rust 标签栈未闭合/多余闭合错误），去重并按源码位置升序排列。 */
export function buildHtmlProblems(input: {
  source: string;
  tagPairs: Uint32Array;
  unmatched: Uint32Array;
  lineStarts: Uint32Array;
  parse5Diagnostics?: Parse5DiagnosticLike[];
  maxItems?: number;
}): HtmlProblemsReport {
  const { source, tagPairs, unmatched, lineStarts } = input;
  const maxItems = input.maxItems ?? 300;
  const len = source.length;
  const items: HtmlProblemItem[] = [];

  for (const d of input.parse5Diagnostics || []) {
    let start: number;
    if (typeof d.start === 'number' && Number.isFinite(d.start)) start = d.start;
    else {
      const line0 = Math.max(0, Math.min(Math.max(0, lineStarts.length - 1), (d.line || 1) - 1));
      start = (lineStarts[line0] || 0) + Math.max(0, (d.col || 1) - 1);
    }
    start = Math.max(0, Math.min(len, start));
    let end = typeof d.end === 'number' && d.end > start ? Math.min(len, d.end) : Math.min(len, start + 1);
    if (end < start) end = start;
    const lineCol = typeof d.line === 'number' && d.line > 0 && typeof d.start !== 'number'
      ? { line: d.line, col: Math.max(1, d.col || 1) }
      : lineColFromLineStarts(lineStarts, start);
    const msg = HTML_PARSE_ERROR_ZH[d.code]
      ? describeHtmlParseError(d.code)
      : (d.message || describeHtmlParseError(d.code));
    items.push({
      code: d.code || 'html-parse-error',
      message: msg,
      line: lineCol.line,
      col: lineCol.col,
      start,
      end,
      severity: d.severity || severityForHtmlParseError(d.code),
      source: 'parse5-html5',
    });
  }

  const overlapsExisting = (s: number, e: number, predicate?: (it: HtmlProblemItem) => boolean): boolean => {
    for (const it of items) {
      if (it.end < s - 1 || it.start > e + 1) continue;
      if (s >= it.start - 1 && s <= it.end + 1) {
        if (!predicate || predicate(it)) return true;
      }
    }
    return false;
  };

  // 未闭合非可选闭合标签（closeStart=0）
  const tagPairEntries = Math.floor(tagPairs.length / 4);
  for (let k = 0; k < tagPairEntries && items.length < 6000; k += 1) {
    const os = tagPairs[k * 4];
    const oe = tagPairs[k * 4 + 1];
    const cs = tagPairs[k * 4 + 2];
    if (cs !== 0 || oe <= os || os >= len) continue;
    const raw = source.slice(os, Math.min(oe, len));
    if (/\/\s*>$/.test(raw)) continue; // /> 写法由 parse5 non-void...trailing-solidus 给出提示，避免重复报错
    const m = /^<\s*([a-zA-Z][\w:-]*)/.exec(raw);
    if (!m) continue;
    const tag = m[1].toLowerCase();
    if (HTML_VOID_TAG_SET.has(tag) || HTML_OPTIONAL_END_TAG_SET.has(tag)) continue;
    // 若已有 eof-in-* 错误落在此开始标签区间内（如未闭合 <textarea>），保留更具体的 parse5 描述
    if (overlapsExisting(os, oe, (it) => it.code.startsWith('eof-in-'))) continue;
    const loc = lineColFromLineStarts(lineStarts, os);
    items.push({
      code: 'unclosed-tag',
      message: `未闭合或交叉嵌套标签 <${tag}>：缺少独立的 </${tag}>（HTML 解析器已自动容错闭合，节点树仍可使用）`,
      line: loc.line,
      col: loc.col,
      start: os,
      end: oe,
      severity: 'error',
      source: 'rust-tag-stack',
    });
  }

  // 多余闭合标签（unmatched kind=3）
  const unmatchedEntries = Math.floor(unmatched.length / 2);
  for (let k = 0; k < unmatchedEntries && items.length < 6000; k += 1) {
    const pos = unmatched[k * 2];
    const kind = unmatched[k * 2 + 1];
    if (kind !== 3 || pos >= len) continue;
    if (overlapsExisting(pos, pos + 2, (it) => it.code === 'unexpected-closing-tag' || it.code === 'end-tag-without-matching-open-element')) continue;
    const gt = source.indexOf('>', pos);
    const end = gt > pos && gt - pos < 512 ? gt + 1 : Math.min(len, pos + 12);
    const nameMatch = /^<\/\s*([a-zA-Z][\w:-]*)/.exec(source.slice(pos, end));
    const tagName = nameMatch ? nameMatch[1] : '?';
    const loc = lineColFromLineStarts(lineStarts, pos);
    items.push({
      code: 'unexpected-closing-tag',
      message: `多余的闭合标签 </${tagName}>：未找到与之匹配的开始标签（解析时已忽略或触发改写恢复）`,
      line: loc.line,
      col: loc.col,
      start: pos,
      end,
      severity: 'error',
      source: 'rust-tag-stack',
    });
  }

  items.sort((a, b) => (a.start - b.start) || (b.end - a.end) || a.code.localeCompare(b.code));
  let errorCount = 0;
  let warningCount = 0;
  let infoCount = 0;
  for (const it of items) {
    if (it.severity === 'error') errorCount += 1;
    else if (it.severity === 'warning') warningCount += 1;
    else infoCount += 1;
  }
  return {
    items: items.slice(0, Math.max(0, maxItems)),
    errorCount,
    warningCount,
    infoCount,
    truncated: items.length > maxItems,
  };
}
