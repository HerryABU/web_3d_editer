import { normalizeCodeLanguage, TOKEN_KIND, TOKEN_KIND_COUNT, type CodeTokenizeResult } from './types.ts';

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr',
]);

const JS_KEYWORDS = new Set([
  'import', 'export', 'from', 'as', 'default', 'const', 'let', 'var', 'function', 'class', 'extends',
  'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'new', 'delete',
  'typeof', 'instanceof', 'in', 'of', 'void', 'this', 'super', 'yield', 'async', 'await', 'try',
  'catch', 'finally', 'throw', 'static', 'get', 'set', 'interface', 'implements', 'enum', 'namespace',
  'declare', 'readonly', 'public', 'private', 'protected', 'abstract', 'satisfies', 'keyof', 'infer',
  'is', 'asserts', 'module', 'require',
]);

const TS_TYPES = new Set([
  'string', 'number', 'boolean', 'any', 'unknown', 'never', 'object', 'symbol', 'bigint', 'type',
]);

const CONST_WORDS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);

const ST_PLAIN = 0, ST_TAG = 1, ST_COMMENT = 2, ST_STRING = 3, ST_CSS_BLOCK = 4, ST_CSS_SELECTOR = 5;
const K = TOKEN_KIND;
const DEFAULT_MAX_TOKENS = 600_000;

const isAsciiWs = (code: number) => code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 11;
const isDigit = (code: number) => code >= 48 && code <= 57;
const isHexDigit = (code: number) => isDigit(code) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102);
const isAlpha = (code: number) => (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
const isUpper = (code: number) => code >= 65 && code <= 90;
const isIdentStart = (code: number) => isAlpha(code) || code === 95 || code === 36 || code >= 128;
const isIdentPart = (code: number) => isAlpha(code) || isDigit(code) || code === 95 || code === 36 || code === 45 || code >= 128;
const isJsIdentPart = (code: number) => isAlpha(code) || isDigit(code) || code === 95 || code === 36 || code >= 128;
const isOpChar = (code: number) => '=+-*%<>!&|^~?:'.includes(String.fromCharCode(code));

function bracketKind(ch: number): number {
  return ch === 40 ? 0 : ch === 91 ? 1 : 2;
}

class TsScanner {
  readonly len: number;
  readonly lineStarts: number[];
  readonly lineCharStarts: number[];
  tokens: number[] = [];
  kindCounts = new Array<number>(TOKEN_KIND_COUNT).fill(0);
  brackets: number[] = [];
  unmatched: number[] = [];
  tagPairs: number[] = [];
  commentSpans: Array<[number, number]> = [];
  bracketStack: Array<[number, number, number]> = [];
  htmlStack: Array<[string, number, number]> = [];
  truncated = false;
  constructor(readonly source: string, readonly maxTokens: number) {
    this.len = source.length;
    this.lineStarts = [0];
    this.lineCharStarts = [0];
    for (let i = 0; i < source.length; i += 1) {
      if (source.charCodeAt(i) === 10) {
        this.lineStarts.push(i + 1);
        this.lineCharStarts.push(i + 1);
      }
    }
  }

  emit(start: number, end: number, kind: number, state: number, flags: number): void {
    if (end <= start) return;
    if (this.tokens.length / 4 >= this.maxTokens) {
      this.truncated = true;
      return;
    }
    this.tokens.push(start, end, kind | (state << 16), flags);
    this.kindCounts[kind] += 1;
  }

  startsCi(pos: number, pat: string): boolean {
    if (pos + pat.length > this.len) return false;
    for (let k = 0; k < pat.length; k += 1) {
      const a = this.source.charCodeAt(pos + k) | 32;
      const b = pat.charCodeAt(k);
      if (a !== b) return false;
    }
    return true;
  }

  pushBracket(ch: number, openU16: number): void {
    this.bracketStack.push([ch, openU16, this.bracketStack.length % 3]);
  }

  closeBracket(openCh: number, closeU16: number): void {
    const top = this.bracketStack[this.bracketStack.length - 1];
    if (top && top[0] === openCh) {
      this.bracketStack.pop();
      this.brackets.push(top[1], closeU16, bracketKind(openCh), top[2]);
      return;
    }
    this.unmatched.push(closeU16, bracketKind(openCh));
  }

  scanQuoted(start: number, quote: number, allowNewline: boolean): [number, number] {
    let i = start + 1;
    while (i < this.len) {
      const c = this.source.charCodeAt(i);
      if (c === 92) { i = Math.min(i + 2, this.len); continue; }
      if (c === quote) return [i + 1, 0];
      if (c === 10 && !allowNewline) return [i, 1];
      i += 1;
    }
    return [this.len, 1];
  }

  scanBlockComment(start: number, closePat: string): number {
    let i = start + 2;
    while (i < this.len) {
      if (this.source.startsWith(closePat, i)) {
        const end = i + closePat.length;
        this.emit(start, end, K.COMMENT, ST_COMMENT, 0);
        this.commentSpans.push([start, end]);
        return end;
      }
      i += 1;
    }
    this.emit(start, this.len, K.COMMENT, ST_COMMENT, 1);
    this.commentSpans.push([start, this.len]);
    return this.len;
  }

  canStartRegex(prevKind: number, prevTail: number): boolean {
    if (prevKind === 0) return true;
    return '(,=:[!&|?{;+-*%<>~^'.includes(String.fromCharCode(prevTail));
  }

  lexJs(start: number, stopAtScriptClose: boolean, language: string): number {
    let i = start;
    const isJson = language === 'json';
    let prevKind = 0, prevTail = 0, prevClassKw = false;
    while (i < this.len) {
      if (stopAtScriptClose && this.startsCi(i, '</script')) {
        const after = i + 8;
        if (after < this.len && (isAsciiWs(this.source.charCodeAt(after)) || this.source.charCodeAt(after) === 62)) break;
      }
      const b = this.source.charCodeAt(i);
      if (isAsciiWs(b)) { i += 1; continue; }
      if (!isJson && b === 47 && i + 1 < this.len) {
        const n1 = this.source.charCodeAt(i + 1);
        if (n1 === 47) {
          let j = i + 2;
          while (j < this.len && this.source.charCodeAt(j) !== 10) {
            if (stopAtScriptClose && this.startsCi(j, '</script')) break;
            j += 1;
          }
          this.emit(i, j, K.COMMENT, ST_COMMENT, 0);
          prevKind = K.COMMENT;
          i = j;
          continue;
        }
        if (n1 === 42) {
          i = this.scanBlockComment(i, '*/');
          prevKind = K.COMMENT;
          continue;
        }
      }
      if (b === 34 || b === 39 || (!isJson && b === 96)) {
        const [end, flags] = this.scanQuoted(i, b, b === 96);
        let kind: number = K.STRING;
        if (isJson) {
          let k = end;
          while (k < this.len && isAsciiWs(this.source.charCodeAt(k))) k += 1;
          if (k < this.len && this.source.charCodeAt(k) === 58) kind = K.PROPERTY;
        }
        this.emit(i, end, kind, ST_STRING, flags);
        prevKind = kind;
        prevTail = 34;
        prevClassKw = false;
        i = end;
        continue;
      }
      if (!isJson && b === 47 && this.canStartRegex(prevKind, prevTail)) {
        let j = i + 1, inClass = false, closed = false;
        while (j < this.len) {
          const c = this.source.charCodeAt(j);
          if (c === 92) { j = Math.min(j + 2, this.len); continue; }
          if (c === 10) break;
          if (c === 91) inClass = true;
          else if (c === 93) inClass = false;
          else if (c === 47 && !inClass) { j += 1; closed = true; break; }
          j += 1;
        }
        if (closed) while (j < this.len && isAlpha(this.source.charCodeAt(j))) j += 1;
        this.emit(i, j, K.REGEXP, 0, closed ? 0 : 1);
        prevKind = K.REGEXP;
        prevTail = 47;
        prevClassKw = false;
        i = j;
        continue;
      }
      if (isDigit(b) || (b === 46 && i + 1 < this.len && isDigit(this.source.charCodeAt(i + 1)))) {
        let j = i;
        if (b === 48 && j + 1 < this.len && 'xXbBoO'.includes(this.source[j + 1])) {
          j += 2;
          while (j < this.len && (isHexDigit(this.source.charCodeAt(j)) || this.source.charCodeAt(j) === 95)) j += 1;
        } else {
          while (j < this.len && (isDigit(this.source.charCodeAt(j)) || this.source.charCodeAt(j) === 95)) j += 1;
          if (j < this.len && this.source.charCodeAt(j) === 46) {
            j += 1;
            while (j < this.len && (isDigit(this.source.charCodeAt(j)) || this.source.charCodeAt(j) === 95)) j += 1;
          }
          if (j < this.len && (this.source[j] === 'e' || this.source[j] === 'E')) {
            let k = j + 1;
            if (k < this.len && (this.source[k] === '+' || this.source[k] === '-')) k += 1;
            const ds = k;
            while (k < this.len && isDigit(this.source.charCodeAt(k))) k += 1;
            if (k > ds) j = k;
          }
        }
        if (j < this.len && this.source.charCodeAt(j) === 110) j += 1;
        this.emit(i, j, K.NUMBER, 0, 0);
        prevKind = K.NUMBER;
        prevTail = 48;
        prevClassKw = false;
        i = j;
        continue;
      }
      if (isIdentStart(b)) {
        let j = i + 1;
        while (j < this.len && isJsIdentPart(this.source.charCodeAt(j))) j += 1;
        const w = this.source.slice(i, j);
        let nextNonWs = j;
        while (nextNonWs < this.len && isAsciiWs(this.source.charCodeAt(nextNonWs))) nextNonWs += 1;
        const followedParen = nextNonWs < this.len && this.source.charCodeAt(nextNonWs) === 40;
        const kind = CONST_WORDS.has(w) ? K.CONSTANT
          : TS_TYPES.has(w) && !isJson ? K.TYPE
          : !isJson && JS_KEYWORDS.has(w) ? K.KEYWORD
          : prevClassKw ? K.CLASS
          : !isJson && followedParen ? K.FUNCTION
          : isUpper(b) && !isJson ? K.TYPE
          : K.VARIABLE;
        this.emit(i, j, kind, 0, 0);
        prevClassKw = w === 'class' || w === 'extends';
        prevKind = kind;
        prevTail = this.source.charCodeAt(j - 1);
        i = j;
        continue;
      }
      if (b === 40 || b === 41 || b === 91 || b === 93 || b === 123 || b === 125) {
        this.emit(i, i + 1, K.DELIMITER, 0, 0);
        if (b === 40) this.pushBracket(40, i);
        else if (b === 91) this.pushBracket(91, i);
        else if (b === 123) this.pushBracket(123, i);
        else if (b === 41) this.closeBracket(40, i);
        else if (b === 93) this.closeBracket(91, i);
        else if (b === 125) this.closeBracket(123, i);
        prevKind = K.DELIMITER;
        prevTail = b;
        prevClassKw = false;
        i += 1;
        continue;
      }
      if (isOpChar(b)) {
        let j = i + 1;
        while (j < this.len && j - i < 4 && isOpChar(this.source.charCodeAt(j))) j += 1;
        this.emit(i, j, K.OPERATOR, 0, 0);
        prevKind = K.OPERATOR;
        prevTail = this.source.charCodeAt(j - 1);
        prevClassKw = false;
        i = j;
        continue;
      }
      this.emit(i, i + 1, K.DELIMITER, 0, 0);
      prevKind = K.DELIMITER;
      prevTail = b;
      prevClassKw = false;
      i += 1;
    }
    return i;
  }

  lexCss(start: number, stopAtStyleClose: boolean): number {
    let i = start, braceDepth = 0, expectValue = false;
    while (i < this.len) {
      if (stopAtStyleClose && this.startsCi(i, '</style')) {
        const after = i + 7;
        if (after < this.len && (isAsciiWs(this.source.charCodeAt(after)) || this.source.charCodeAt(after) === 62)) break;
      }
      const b = this.source.charCodeAt(i);
      if (isAsciiWs(b)) { i += 1; continue; }
      if (b === 47 && i + 1 < this.len && this.source.charCodeAt(i + 1) === 42) {
        i = this.scanBlockComment(i, '*/');
        continue;
      }
      if (b === 34 || b === 39) {
        const [end, flags] = this.scanQuoted(i, b, false);
        this.emit(i, end, K.STRING, ST_STRING, flags);
        i = end;
        continue;
      }
      if (this.startsCi(i, '<!--')) {
        let j = i + 4;
        while (j < this.len && !this.startsCi(j, '-->')) j += 1;
        const end = j < this.len ? Math.min(j + 3, this.len) : this.len;
        this.emit(i, end, K.COMMENT, ST_COMMENT, 0);
        i = end;
        continue;
      }
      if (b === 123) {
        this.emit(i, i + 1, K.DELIMITER, ST_CSS_BLOCK, 0);
        this.pushBracket(123, i);
        braceDepth += 1;
        expectValue = false;
        i += 1;
        continue;
      }
      if (b === 125) {
        this.emit(i, i + 1, K.DELIMITER, ST_CSS_BLOCK, 0);
        this.closeBracket(123, i);
        braceDepth = Math.max(0, braceDepth - 1);
        expectValue = false;
        i += 1;
        continue;
      }
      if (b === 40 || b === 91) {
        this.emit(i, i + 1, K.DELIMITER, 0, 0);
        this.pushBracket(b, i);
        i += 1;
        continue;
      }
      if (b === 41 || b === 93) {
        this.emit(i, i + 1, K.DELIMITER, 0, 0);
        this.closeBracket(b === 41 ? 40 : 91, i);
        i += 1;
        continue;
      }
      if (b === 58) {
        this.emit(i, i + 1, K.OPERATOR, 0, 0);
        if (braceDepth > 0) expectValue = true;
        i += 1;
        continue;
      }
      if (b === 59 || b === 44) {
        this.emit(i, i + 1, K.DELIMITER, 0, 0);
        if (b === 59) expectValue = false;
        i += 1;
        continue;
      }
      if (b === 64) {
        let j = i + 1;
        while (j < this.len && isIdentPart(this.source.charCodeAt(j))) j += 1;
        this.emit(i, j, K.KEYWORD, 0, 0);
        i = j;
        continue;
      }
      if (b === 35) {
        let j = i + 1;
        while (j < this.len && isHexDigit(this.source.charCodeAt(j)) && j - i <= 8) j += 1;
        if (expectValue && j > i + 1) {
          this.emit(i, j, K.NUMBER, 0, 0);
        } else {
          j = i + 1;
          while (j < this.len && isIdentPart(this.source.charCodeAt(j))) j += 1;
          this.emit(i, j, K.SELECTOR, ST_CSS_SELECTOR, 0);
        }
        i = j;
        continue;
      }
      if (isIdentStart(b) || (b === 45 && i + 1 < this.len && (this.source.charCodeAt(i + 1) === 45 || isIdentStart(this.source.charCodeAt(i + 1))))) {
        let j = i + 1;
        while (j < this.len && isIdentPart(this.source.charCodeAt(j))) j += 1;
        const word = this.source.slice(i, j).toLowerCase();
        let k = j;
        while (k < this.len && isAsciiWs(this.source.charCodeAt(k))) k += 1;
        const followedColon = k < this.len && this.source.charCodeAt(k) === 58;
        let kind: number;
        if (braceDepth === 0 || !expectValue) {
          kind = braceDepth > 0 && followedColon ? K.PROPERTY : K.SELECTOR;
        } else if (k < this.len && this.source.charCodeAt(k) === 40) {
          if (word === 'url') {
            let u = k + 1;
            while (u < this.len && this.source.charCodeAt(u) !== 41) u += 1;
            const end = Math.min(u + 1, this.len);
            this.emit(i, end, K.STRING, ST_STRING, u < this.len ? 0 : 1);
            i = end;
            continue;
          }
          kind = K.FUNCTION;
        } else {
          kind = K.ATTR_VALUE;
        }
        const state = braceDepth > 0 ? ST_CSS_BLOCK : ST_CSS_SELECTOR;
        this.emit(i, j, kind, state, 0);
        i = j;
        continue;
      }
      if (b === 33 && this.startsCi(i, '!important')) {
        this.emit(i, i + 10, K.KEYWORD, ST_CSS_BLOCK, 0);
        i += 10;
        continue;
      }
      if (isDigit(b) || (b === 46 && i + 1 < this.len && isDigit(this.source.charCodeAt(i + 1)))) {
        let j = i;
        while (j < this.len && (isDigit(this.source.charCodeAt(j)) || this.source.charCodeAt(j) === 46 || this.source.charCodeAt(j) === 37)) j += 1;
        while (j < this.len && (isAlpha(this.source.charCodeAt(j)) || this.source.charCodeAt(j) === 95)) j += 1;
        this.emit(i, j, K.NUMBER, 0, 0);
        i = j;
        continue;
      }
      if (b === 46) {
        let j = i + 1;
        while (j < this.len && isIdentPart(this.source.charCodeAt(j))) j += 1;
        if (j > i + 1) {
          this.emit(i, j, K.CLASS, ST_CSS_SELECTOR, 0);
          i = j;
          continue;
        }
      }
      if ('=~|>+*-'.includes(this.source[i])) this.emit(i, i + 1, K.OPERATOR, 0, 0);
      else this.emit(i, i + 1, K.DELIMITER, 0, 0);
      i += 1;
    }
    return i;
  }

  lexHtml(): void {
    let i = 0;
    while (i < this.len) {
      const b = this.source.charCodeAt(i);
      if (b !== 60) {
        const textStart = i;
        while (i < this.len && this.source.charCodeAt(i) !== 60) i += 1;
        let p = textStart;
        while (p < i) {
          if (isAsciiWs(this.source.charCodeAt(p))) { p += 1; continue; }
          if (this.source.charCodeAt(p) === 38) {
            let e = p + 1;
            while (e < i && e - p < 32 && (isAlpha(this.source.charCodeAt(e)) || isDigit(this.source.charCodeAt(e)) || this.source.charCodeAt(e) === 35)) e += 1;
            if (e < i && this.source.charCodeAt(e) === 59 && e > p + 1) {
              this.emit(p, e + 1, K.ENTITY, 0, 0);
              p = e + 1;
              continue;
            }
          }
          const s = p;
          // 裸 '&'（非合法实体）至少前进 1 个字符，避免与 Rust 词法器同款的零推进死循环
          if (this.source.charCodeAt(p) === 38) p += 1;
          while (p < i && !isAsciiWs(this.source.charCodeAt(p)) && this.source.charCodeAt(p) !== 38) p += 1;
          this.emit(s, p, K.PLAIN, 0, 0);
        }
        continue;
      }
      if (this.startsCi(i, '<!--')) {
        let j = i + 4;
        while (j < this.len && !this.startsCi(j, '-->')) j += 1;
        const end = j < this.len ? Math.min(j + 3, this.len) : this.len;
        this.emit(i, end, K.COMMENT, ST_COMMENT, j < this.len ? 0 : 1);
        this.commentSpans.push([i, end]);
        i = end;
        continue;
      }
      if (i + 1 < this.len && (this.source.charCodeAt(i + 1) === 33 || this.source.charCodeAt(i + 1) === 63)) {
        let j = i + 2;
        while (j < this.len && this.source.charCodeAt(j) !== 62) j += 1;
        const end = j < this.len ? j + 1 : this.len;
        this.emit(i, end, K.META, ST_TAG, j < this.len ? 0 : 1);
        i = end;
        continue;
      }
      const isClose = i + 1 < this.len && this.source.charCodeAt(i + 1) === 47;
      const nameStart = isClose ? i + 2 : i + 1;
      if (nameStart < this.len && isAlpha(this.source.charCodeAt(nameStart))) {
        const openStartU16 = i;
        this.emit(i, nameStart, K.TAG_PUNCT, ST_TAG, 0);
        let j = nameStart + 1;
        while (j < this.len) {
          const c = this.source.charCodeAt(j);
          if (!(isAlpha(c) || isDigit(c) || c === 58 || c === 95 || c === 45)) break;
          j += 1;
        }
        const tagNameLower = this.source.slice(nameStart, j).toLowerCase();
        this.emit(nameStart, j, K.TAG, ST_TAG, 0);
        let cursor = j, selfClosing = false, closed = false;
        while (cursor < this.len) {
          const c = this.source.charCodeAt(cursor);
          if (isAsciiWs(c)) { cursor += 1; continue; }
          if (c === 47 && cursor + 1 < this.len && this.source.charCodeAt(cursor + 1) === 62) {
            this.emit(cursor, cursor + 2, K.TAG_PUNCT, ST_TAG, 0);
            cursor += 2;
            selfClosing = true;
            closed = true;
            break;
          }
          if (c === 62) {
            this.emit(cursor, cursor + 1, K.TAG_PUNCT, ST_TAG, 0);
            cursor += 1;
            closed = true;
            break;
          }
          if (c === 61) {
            this.emit(cursor, cursor + 1, K.OPERATOR, ST_TAG, 0);
            cursor += 1;
            while (cursor < this.len && isAsciiWs(this.source.charCodeAt(cursor))) cursor += 1;
            if (cursor < this.len && (this.source.charCodeAt(cursor) === 34 || this.source.charCodeAt(cursor) === 39)) {
              const q = this.source.charCodeAt(cursor);
              let e = cursor + 1;
              while (e < this.len && this.source.charCodeAt(e) !== q) e += 1;
              const end = e < this.len ? e + 1 : e;
              this.emit(cursor, end, K.STRING, ST_STRING, e < this.len ? 0 : 1);
              cursor = end;
            } else {
              const vs = cursor;
              while (cursor < this.len && !isAsciiWs(this.source.charCodeAt(cursor)) && this.source.charCodeAt(cursor) !== 62) cursor += 1;
              this.emit(vs, cursor, K.ATTR_VALUE, ST_TAG, 0);
            }
            continue;
          }
          const attrS = cursor;
          while (cursor < this.len) {
            const cc = this.source.charCodeAt(cursor);
            if (isAsciiWs(cc) || cc === 61 || cc === 62 || cc === 47) break;
            cursor += 1;
          }
          if (cursor > attrS) this.emit(attrS, cursor, K.ATTR_NAME, ST_TAG, 0);
          else cursor += 1;
        }
        const tagEndU16 = cursor;
        i = cursor;
        const isVoid = VOID_TAGS.has(tagNameLower) || selfClosing;
        if (!closed) {
          if (!isClose && !isVoid) this.htmlStack.push([tagNameLower, openStartU16, tagEndU16]);
          break;
        }
        if (isClose) {
          let found = -1;
          for (let k = this.htmlStack.length - 1; k >= 0; k -= 1) {
            if (this.htmlStack[k][0] === tagNameLower) { found = k; break; }
          }
          if (found >= 0) {
            while (this.htmlStack.length > found + 1) {
              const popped = this.htmlStack.pop()!;
              this.tagPairs.push(popped[1], popped[2], 0, 0);
            }
            const popped = this.htmlStack.pop()!;
            this.tagPairs.push(popped[1], popped[2], openStartU16, tagEndU16);
          } else {
            this.unmatched.push(openStartU16, 3);
          }
          continue;
        }
        if (isVoid) {
          this.tagPairs.push(openStartU16, tagEndU16, 0, 0);
          continue;
        }
        const isScript = tagNameLower === 'script';
        const isStyle = tagNameLower === 'style';
        this.htmlStack.push([tagNameLower, openStartU16, tagEndU16]);
        if (isScript) i = this.lexJs(i, true, 'javascript');
        else if (isStyle) i = this.lexCss(i, true);
        continue;
      }
      this.emit(i, i + 1, K.PLAIN, 0, 0);
      i += 1;
    }
    for (const [, s0, s1] of this.htmlStack.splice(0)) this.tagPairs.push(s0, s1, 0, 0);
    const pairs: number[][] = [];
    for (let k = 0; k + 3 < this.tagPairs.length; k += 4) {
      pairs.push([this.tagPairs[k], this.tagPairs[k + 1], this.tagPairs[k + 2], this.tagPairs[k + 3]]);
    }
    pairs.sort((a, b) => a[0] - b[0] || b[3] - a[3]);
    this.tagPairs = pairs.flat();
  }

  lineOfU16(pos: number): number {
    let lo = 0, hi = this.lineStarts.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.lineStarts[mid] <= pos) lo = mid + 1;
      else hi = mid;
    }
    return Math.max(0, lo - 1);
  }

  buildFolds(): number[] {
    const entries: Array<[number, number, number]> = [];
    for (const [s, e] of this.commentSpans) {
      const sl = this.lineOfU16(s);
      const el = this.lineOfU16(Math.max(s, e - 1));
      if (el > sl) entries.push([sl, el, 1]);
    }
    for (let k = 0; k + 3 < this.tagPairs.length; k += 4) {
      if (this.tagPairs[k + 2] > 0) {
        const sl = this.lineOfU16(this.tagPairs[k]);
        const el = this.lineOfU16(Math.max(this.tagPairs[k], this.tagPairs[k + 3] - 1));
        if (el > sl) entries.push([sl, el, 2]);
      }
    }
    const lineCount = this.lineCharStarts.length;
    const regionStack: number[] = [];
    const indentStack: Array<[number, number]> = [];
    let lastNonblank: number | null = null;
    for (let li = 0; li < lineCount; li += 1) {
      const bs = this.lineCharStarts[li];
      const be = li + 1 < lineCount ? this.lineCharStarts[li + 1] : this.len;
      let indent = 0, fnw: number | null = null;
      for (let k = bs; k < be; k += 1) {
        const c = this.source.charCodeAt(k);
        if (c === 32) indent += 1;
        else if (c === 9) indent += 4;
        else if (c !== 13 && c !== 10) { fnw = k; break; }
      }
      if (fnw === null) continue;
      const trimmed = this.source.slice(fnw, be);
      const lnum = li;
      if (trimmed.startsWith('#region') || trimmed.startsWith('// #region') || trimmed.startsWith('//#region')
          || trimmed.startsWith('/* #region') || trimmed.startsWith('<!-- #region')) {
        regionStack.push(lnum);
      } else if (trimmed.startsWith('#endregion') || trimmed.startsWith('// #endregion') || trimmed.startsWith('//#endregion')
          || trimmed.startsWith('/* #endregion') || trimmed.startsWith('<!-- #endregion')) {
        const rs = regionStack.pop();
        if (rs !== undefined && lnum > rs) entries.push([rs, lnum, 3]);
      }
      while (indentStack.length > 0) {
        const [topIndent, startL] = indentStack[indentStack.length - 1];
        if (indent <= topIndent) {
          indentStack.pop();
          const endL = lastNonblank ?? lnum - 1;
          if (endL > startL) entries.push([startL, endL, 0]);
        } else break;
      }
      indentStack.push([indent, lnum]);
      lastNonblank = lnum;
    }
    const endLine = lineCount - 1;
    while (indentStack.length > 0) {
      const [, startL] = indentStack.pop()!;
      const endL = lastNonblank ?? endLine;
      if (endL > startL) entries.push([startL, endL, 0]);
    }
    while (regionStack.length > 0) {
      const rs = regionStack.pop()!;
      if (endLine > rs) entries.push([rs, endLine, 3]);
    }
    entries.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const out: number[] = [];
    let prevS = -1, prevE = -1;
    for (const [s, e, k] of entries) {
      if (s === prevS && e === prevE) continue;
      out.push(s, e, k);
      prevS = s; prevE = e;
    }
    return out;
  }

  finish(): void {
    for (const [ch, openU16] of this.bracketStack.splice(0)) this.unmatched.push(openU16, bracketKind(ch));
    const pairs: number[][] = [];
    for (let k = 0; k + 3 < this.brackets.length; k += 4) {
      pairs.push([this.brackets[k], this.brackets[k + 1], this.brackets[k + 2], this.brackets[k + 3]]);
    }
    pairs.sort((a, b) => a[0] - b[0]);
    this.brackets = pairs.flat();
  }
}

export function codeTokenizeFallback(source: string, language: string, maxTokens = DEFAULT_MAX_TOKENS): CodeTokenizeResult {
  const t0 = performance.now();
  const lang = normalizeCodeLanguage(language);
  const max = maxTokens > 0 ? maxTokens : DEFAULT_MAX_TOKENS;
  const s = new TsScanner(source, max);
  if (lang === 'html') s.lexHtml();
  else if (lang === 'css') s.lexCss(0, false);
  else s.lexJs(0, false, lang);
  s.finish();
  const folds = s.buildFolds();
  return {
    tokens: new Uint32Array(s.tokens),
    lineStarts: new Uint32Array(s.lineStarts),
    brackets: new Uint32Array(s.brackets),
    unmatched: new Uint32Array(s.unmatched),
    tagPairs: new Uint32Array(s.tagPairs),
    folds: new Uint32Array(folds),
    kindCounts: new Uint32Array(s.kindCounts),
    tokenCount: s.tokens.length / 4,
    lineCount: s.lineStarts.length,
    truncated: s.truncated,
    elapsedMs: performance.now() - t0,
  };
}
