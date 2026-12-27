/** 代码词法与生成内核共享类型（纯数据，可在 Node 主进程、渲染进程或浏览器中使用）。 */

export const TOKEN_KIND_NAMES = [
  'plain', 'tag', 'tagPunctuation', 'attributeName', 'attributeValue', 'string', 'comment',
  'number', 'keyword', 'operator', 'function', 'class', 'variable', 'type', 'meta', 'entity',
  'regexp', 'selector', 'delimiter', 'constant', 'property', 'namespace',
] as const;

export type TokenKindName = (typeof TOKEN_KIND_NAMES)[number];
export const TOKEN_KIND_COUNT = TOKEN_KIND_NAMES.length;

export const TOKEN_KIND = {
  PLAIN: 0,
  TAG: 1,
  TAG_PUNCT: 2,
  ATTR_NAME: 3,
  ATTR_VALUE: 4,
  STRING: 5,
  COMMENT: 6,
  NUMBER: 7,
  KEYWORD: 8,
  OPERATOR: 9,
  FUNCTION: 10,
  CLASS: 11,
  VARIABLE: 12,
  TYPE: 13,
  META: 14,
  ENTITY: 15,
  REGEXP: 16,
  SELECTOR: 17,
  DELIMITER: 18,
  CONSTANT: 19,
  PROPERTY: 20,
  NAMESPACE: 21,
} as const;

export type CodeLanguage = 'html' | 'css' | 'javascript' | 'typescript' | 'json';

export const TOKEN_STATE_NAMES = [
  'root', 'tag', 'comment', 'string', 'css-block', 'css-selector', 'embedded',
] as const;

export const FOLD_KIND_NAMES = ['indent', 'comment', 'tag', 'region'] as const;

export const FLAG_UNCLOSED = 1;

/**
 * 原生/回退统一的紧凑词法结构载荷。
 * - tokens：stride=4 的 Uint32Array [startU16, endU16, kind | (state<<16), flags]（不含纯空白 token）
 * - lineStarts：每行起始 UTF-16 偏移（长度 = lineCount）
 * - brackets：stride=4 [openU16, closeU16, bracketKind(0/1/2), colorDepth(0/1/2)]，按 openU16 升序
 * - unmatched：stride=2 [posU16, kind(0/1/2, 3=多余闭合标签)]
 * - tagPairs：stride=4 [openTagStart, openTagEnd, closeTagStart, closeTagEnd]（无闭合则 close=0）
 * - folds：stride=3 [startLine0, endLine0Inclusive, foldKind(0缩进/1注释/2标签/3region)]
 * - kindCounts：长度 TOKEN_KIND_COUNT 的直方图
 */
export interface CodeTokenizeResult {
  tokens: Uint32Array;
  lineStarts: Uint32Array;
  brackets: Uint32Array;
  unmatched: Uint32Array;
  tagPairs: Uint32Array;
  folds: Uint32Array;
  kindCounts: Uint32Array;
  tokenCount: number;
  lineCount: number;
  truncated: boolean;
  elapsedMs: number;
}

export function normalizeCodeLanguage(input: string): CodeLanguage {
  const lower = (input || '').trim().toLowerCase();
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1) : lower;
  switch (ext) {
    case 'html':
    case 'htm':
    case 'vue':
    case 'svelte':
    case 'xml':
    case 'svg':
    case 'xhtml':
      return 'html';
    case 'css':
    case 'scss':
    case 'less':
      return 'css';
    case 'ts':
    case 'tsx':
    case 'typescript':
      return 'typescript';
    case 'json':
    case 'jsonc':
      return 'json';
    default:
      return 'javascript';
  }
}

/** 根据源码内容与文件名推断语言（用于未指定扩展名的大段粘贴代码）。 */
export function detectCodeLanguage(source: string, hint = ''): CodeLanguage {
  if (hint && hint !== 'auto') return normalizeCodeLanguage(hint);
  const head = source.slice(0, 4096).trimStart();
  if (/^<!doctype\s+html|^<html\b|^<\?xml|<[a-zA-Z][\w:-]*(\s|>|\/)/.test(head)) return 'html';
  if (/^[{[]\s*["}\]]/.test(head) && !/[;=]\s*(?:function|import|const|let)\b/.test(head)) {
    try { JSON.parse(source.slice(0, 2_000_000)); return 'json'; } catch { /* 非完整 JSON */ }
  }
  if (/(?:^|[\s;{}])(?:const|let|var|function|import|export|class)\s/.test(head)) return 'javascript';
  if (/[.#]?[a-zA-Z][\w-]*\s*\{[^}]*:[^}]*\}/.test(head) && !/[=>{]\s*(?:if|for|while|function)\b/.test(head)) return 'css';
  return 'javascript';
}
