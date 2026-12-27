//! VS Code 风格的词法与结构扫描内核（Rust 底层单遍扫描）。
//! 借鉴 VS Code Monarch / TextMate 的状态机思路：
//! - 显式语言状态（HTML 数据态 / 标签态 / CSS 块态 / JS 代码态），`<script>` 与 `<style>` 内嵌对应语言词法；
//! - 字符串、模板串、正则、注释按完整 token 原子消费，避免内部引号/括号干扰结构配对；
//! - 输出紧凑 TypedArray（UTF-16 码元偏移，与 JS 字符串索引一致），渲染与着色交给上层 TS。

#[cfg(not(target_arch = "wasm32"))]
use napi::bindgen_prelude::Uint32Array;
#[cfg(not(target_arch = "wasm32"))]
use napi_derive::napi;

/// WASM 目标下替代 napi Uint32Array 的同接口轻量封装，使扫描主循环零分叉。
#[cfg(target_arch = "wasm32")]
pub struct Uint32Array(pub Vec<u32>);
#[cfg(target_arch = "wasm32")]
impl Uint32Array {
    pub fn new(values: Vec<u32>) -> Self {
        Self(values)
    }
}

// Token 类型 ID（与 packages/native-bridge/src/code/types.ts 的 TOKEN_KIND_NAMES 顺序严格一致）
pub const KIND_PLAIN: u32 = 0;
pub const KIND_TAG: u32 = 1;
pub const KIND_TAG_PUNCT: u32 = 2;
pub const KIND_ATTR_NAME: u32 = 3;
pub const KIND_ATTR_VALUE: u32 = 4;
pub const KIND_STRING: u32 = 5;
pub const KIND_COMMENT: u32 = 6;
pub const KIND_NUMBER: u32 = 7;
pub const KIND_KEYWORD: u32 = 8;
pub const KIND_OPERATOR: u32 = 9;
pub const KIND_FUNCTION: u32 = 10;
pub const KIND_CLASS: u32 = 11;
pub const KIND_VARIABLE: u32 = 12;
pub const KIND_TYPE: u32 = 13;
pub const KIND_META: u32 = 14;
pub const KIND_ENTITY: u32 = 15;
pub const KIND_REGEXP: u32 = 16;
pub const KIND_SELECTOR: u32 = 17;
pub const KIND_DELIMITER: u32 = 18;
pub const KIND_CONSTANT: u32 = 19;
pub const KIND_PROPERTY: u32 = 20;
pub const KIND_NAMESPACE: u32 = 21;
pub const TOKEN_KIND_COUNT: usize = 22;

// 状态 ID（打包在 tokens[i*4+2] 的高 16 位：kind | state << 16）
pub const STATE_ROOT: u32 = 0;
pub const STATE_TAG: u32 = 1;
pub const STATE_COMMENT: u32 = 2;
pub const STATE_STRING: u32 = 3;
pub const STATE_CSS_BLOCK: u32 = 4;
pub const STATE_CSS_SELECTOR: u32 = 5;
pub const STATE_EMBEDDED: u32 = 6;

// flags 位定义
pub const FLAG_UNCLOSED: u32 = 1;

const DEFAULT_MAX_TOKENS: usize = 600_000;

#[cfg(target_arch = "wasm32")]
#[link(wasm_import_module = "web3d_env")]
extern "C" {
    fn web3d_now_ms() -> f64;
}

fn now_millis() -> f64 {
    #[cfg(not(target_arch = "wasm32"))]
    {
        static START: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();
        START.get_or_init(std::time::Instant::now).elapsed().as_secs_f64() * 1000.0
    }
    #[cfg(target_arch = "wasm32")]
    unsafe {
        web3d_now_ms()
    }
}

// 注意：Rust 的 cfg_attr 不支持过程宏属性（会报 expected non-macro attribute），
// 因此非 WASM 目标直接用 #[cfg] + #[napi] 叠加；WASM 目标保留纯 Rust 结构供 wasm_ffi 复用。
#[cfg(not(target_arch = "wasm32"))]
#[napi(object)]
pub struct NativeCodeTokenizeResult {
    /// 扁平 token 记录，stride=4：[startU16, endU16, kind | state<<16, flags]（跳过纯空白 token）。
    pub tokens: Uint32Array,
    /// 每行起始 UTF-16 偏移（长度 = lineCount，末尾不含总长哨兵，末行结尾即源码总长）。
    #[napi(js_name = "lineStarts")]
    pub line_starts: Uint32Array,
    /// 已配对括号，stride=4：[openStartU16, closeStartU16, bracketKind(0/1/2), colorDepth]。
    pub brackets: Uint32Array,
    /// 未配对括号，stride=2：[posU16, bracketKind(0/1/2/3=闭合标签)]。
    pub unmatched: Uint32Array,
    /// 已配对/叶子 HTML 标签区间，stride=4：[openStart, openEnd, closeStart, closeEnd]（无闭合标签则 close=0）。
    #[napi(js_name = "tagPairs")]
    pub tag_pairs: Uint32Array,
    /// 折叠区间，stride=3：[startLine0, endLine0(含), kind(0=缩进,1=注释,2=标签,3=region)]。
    pub folds: Uint32Array,
    /// 各 TokenKind 的数量直方图（长度 = TOKEN_KIND_COUNT）。
    #[napi(js_name = "kindCounts")]
    pub kind_counts: Uint32Array,
    #[napi(js_name = "tokenCount")]
    pub token_count: u32,
    #[napi(js_name = "lineCount")]
    pub line_count: u32,
    pub truncated: bool,
    #[napi(js_name = "elapsedMs")]
    pub elapsed_ms: f64,
}

#[cfg(target_arch = "wasm32")]
pub struct NativeCodeTokenizeResult {
    pub tokens: Uint32Array,
    pub line_starts: Uint32Array,
    pub brackets: Uint32Array,
    pub unmatched: Uint32Array,
    pub tag_pairs: Uint32Array,
    pub folds: Uint32Array,
    pub kind_counts: Uint32Array,
    pub token_count: u32,
    pub line_count: u32,
    pub truncated: bool,
    pub elapsed_ms: f64,
}

#[cfg(not(target_arch = "wasm32"))]
#[napi(js_name = "codeTokenKinds")]
pub fn code_token_kinds() -> Vec<String> {
    [
        "plain", "tag", "tagPunctuation", "attributeName", "attributeValue", "string", "comment",
        "number", "keyword", "operator", "function", "class", "variable", "type", "meta", "entity",
        "regexp", "selector", "delimiter", "constant", "property", "namespace",
    ]
    .iter()
    .map(|s| (*s).to_string())
    .collect()
}

const VOID_TAGS: &[&str] = &[
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
    "param", "source", "track", "wbr",
];

fn is_void_tag(name: &[u8]) -> bool {
    VOID_TAGS.iter().any(|t| t.as_bytes() == name)
}

fn is_ident_start(b: u8) -> bool {
    b.is_ascii_alphabetic() || b == b'_' || b == b'$' || b >= 0x80
}

fn is_ident_part(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_' || b == b'$' || b == b'-' || b >= 0x80
}

fn is_js_ident_part(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_' || b == b'$' || b >= 0x80
}

fn u16_len_of(bytes: &[u8]) -> usize {
    let mut n = 0usize;
    for &b in bytes {
        if (b & 0xc0) != 0x80 {
            n += if b >= 0xf0 { 2 } else { 1 };
        }
    }
    n
}

#[inline]
fn line_of_u16(line_starts: &[u32], pos_u16: u32) -> u32 {
    // partition_point：找第一个 > pos 的下标再减一
    let idx = line_starts.partition_point(|&s| s <= pos_u16);
    (idx.saturating_sub(1)) as u32
}

fn is_js_keyword(w: &[u8]) -> bool {
    matches!(
        w,
        b"import" | b"export" | b"from" | b"as" | b"default" | b"const" | b"let" | b"var"
            | b"function" | b"class" | b"extends" | b"return" | b"if" | b"else" | b"for"
            | b"while" | b"do" | b"switch" | b"case" | b"break" | b"continue" | b"new"
            | b"delete" | b"typeof" | b"instanceof" | b"in" | b"of" | b"void" | b"this"
            | b"super" | b"yield" | b"async" | b"await" | b"try" | b"catch" | b"finally"
            | b"throw" | b"static" | b"get" | b"set" | b"interface" | b"implements"
            | b"enum" | b"namespace" | b"declare" | b"readonly" | b"public" | b"private"
            | b"protected" | b"abstract" | b"satisfies" | b"keyof" | b"infer" | b"is"
            | b"asserts" | b"module" | b"require"
    )
}

fn is_ts_type(w: &[u8]) -> bool {
    matches!(
        w,
        b"string" | b"number" | b"boolean" | b"any" | b"unknown" | b"never" | b"object"
            | b"symbol" | b"bigint" | b"undefined" | b"type"
    )
}

fn is_const_word(w: &[u8]) -> bool {
    matches!(w, b"true" | b"false" | b"null" | b"undefined" | b"NaN" | b"Infinity")
}

struct Scanner<'a> {
    src: &'a str,
    bytes: &'a [u8],
    line_starts: Vec<u32>,
    line_byte_starts: Vec<usize>,
    track_byte: usize,
    track_u16: usize,
    max_tokens: usize,
    truncated: bool,
    pub tokens: Vec<u32>,
    pub kind_counts: Vec<u32>,
    pub brackets: Vec<u32>,
    pub unmatched: Vec<u32>,
    pub tag_pairs: Vec<u32>,
    comment_spans: Vec<(u32, u32)>,
    bracket_stack: Vec<(u8, u32, u32)>, // (openChar, openU16, color)
    html_stack: Vec<(Vec<u8>, u32, u32)>, // (nameLower, tagStartU16, tagEndU16)
}

impl<'a> Scanner<'a> {
    fn new(src: &'a str, max_tokens: usize) -> Self {
        let bytes = src.as_bytes();
        let mut line_starts = vec![0u32];
        let mut line_byte_starts = vec![0usize];
        let mut u16pos = 0u32;
        for (i, &b) in bytes.iter().enumerate() {
            if b == b'\n' {
                line_starts.push(u16pos + 1);
                line_byte_starts.push(i + 1);
            }
            if (b & 0xc0) != 0x80 {
                u16pos += if b >= 0xf0 { 2 } else { 1 };
            }
        }
        Self {
            src,
            bytes,
            line_starts,
            line_byte_starts,
            track_byte: 0,
            track_u16: 0,
            max_tokens: max_tokens.max(1),
            truncated: false,
            tokens: Vec::new(),
            kind_counts: vec![0u32; TOKEN_KIND_COUNT],
            brackets: Vec::new(),
            unmatched: Vec::new(),
            tag_pairs: Vec::new(),
            comment_spans: Vec::new(),
            bracket_stack: Vec::new(),
            html_stack: Vec::new(),
        }
    }

    /// 单调前进到目标字节偏移并返回 UTF-16 偏移（所有调用均按扫描顺序非递减传入 target）。
    #[inline]
    fn u16_at(&mut self, target: usize) -> u32 {
        if target > self.track_byte {
            self.track_u16 += u16_len_of(&self.bytes[self.track_byte..target]);
            self.track_byte = target;
        }
        self.track_u16 as u32
    }

    /// 发射 token 并返回 (startU16, endU16)；track 游标始终前进到 end_byte。
    #[inline]
    fn emit(&mut self, start_byte: usize, end_byte: usize, kind: u32, state: u32, flags: u32) -> (u32, u32) {
        let s = self.u16_at(start_byte);
        let e = self.u16_at(end_byte);
        if end_byte <= start_byte || e <= s {
            return (s, e);
        }
        if (self.tokens.len() / 4) >= self.max_tokens {
            self.truncated = true;
            return (s, e);
        }
        self.tokens.extend_from_slice(&[s, e, kind | (state << 16), flags]);
        self.kind_counts[kind as usize] += 1;
        (s, e)
    }

    #[inline]
    fn starts_ci(&self, pos: usize, pat: &[u8]) -> bool {
        pos + pat.len() <= self.bytes.len()
            && self.bytes[pos..pos + pat.len()].eq_ignore_ascii_case(pat)
    }

    fn push_bracket(&mut self, ch: u8, open_u16: u32) {
        let color = (self.bracket_stack.len() % 3) as u32;
        self.bracket_stack.push((ch, open_u16, color));
    }

    fn close_bracket(&mut self, open_ch: u8, close_u16: u32) {
        if let Some(top) = self.bracket_stack.last().copied() {
            if top.0 == open_ch {
                self.bracket_stack.pop();
                self.brackets.extend_from_slice(&[top.1, close_u16, bracket_kind(open_ch), top.2]);
                return;
            }
        }
        let kind = bracket_kind(open_ch);
        self.unmatched.extend_from_slice(&[close_u16, kind]);
    }

    fn finish_brackets(&mut self) {
        let rest = std::mem::take(&mut self.bracket_stack);
        for (ch, open_u16, _) in rest {
            self.unmatched.extend_from_slice(&[open_u16, bracket_kind(ch)]);
        }
        // 统一按 openU16 升序返回，方便上层二分查找光标所在括号对
        let mut pairs: Vec<[u32; 4]> = self
            .brackets
            .chunks_exact(4)
            .map(|c| [c[0], c[1], c[2], c[3]])
            .collect();
        pairs.sort_by(|a, b| a[0].cmp(&b[0]));
        self.brackets.clear();
        for p in pairs {
            self.brackets.extend_from_slice(&p);
        }
    }

    fn scan_quoted(&mut self, start: usize, limit: usize, quote: u8, allow_newline: bool) -> (usize, u32) {
        let mut i = start + 1;
        while i < limit {
            let b = self.bytes[i];
            if b == b'\\' {
                i = (i + 2).min(limit);
                continue;
            }
            if b == quote {
                return (i + 1, 0);
            }
            if b == b'\n' && !allow_newline {
                return (i, FLAG_UNCLOSED);
            }
            i += 1;
        }
        (limit, FLAG_UNCLOSED)
    }

    fn scan_block_comment(&mut self, start: usize, limit: usize, close_pat: &[u8], kind: u32, state: u32) -> usize {
        let mut i = start + 2;
        while i < limit {
            if i + close_pat.len() <= limit && &self.bytes[i..i + close_pat.len()] == close_pat {
                let end = i + close_pat.len();
                let (s, e) = self.emit(start, end, kind, state, 0);
                self.comment_spans.push((s, e));
                return end;
            }
            i += 1;
        }
        let (s, e) = self.emit(start, limit, kind, state, FLAG_UNCLOSED);
        self.comment_spans.push((s, e));
        limit
    }

    fn can_start_regex(&self, prev_kind: u32, prev_tail: u8) -> bool {
        if prev_kind == 0 {
            return true;
        }
        matches!(prev_tail, b'(' | b',' | b'=' | b':' | b'[' | b'!' | b'&' | b'|' | b'?' | b'{' | b';' | b'+' | b'-' | b'*' | b'%' | b'<' | b'>' | b'~' | b'^')
    }

    /// JavaScript / TypeScript / JSON 词法；stop_at_script_close=true 时在 `</script` 前停止并返回该字节位置。
    fn lex_js(&mut self, start: usize, stop_at_script_close: bool, language: &str) -> usize {
        let limit_all = self.bytes.len();
        let mut i = start;
        let is_json = language == "json";
        let mut prev_kind: u32 = 0;
        let mut prev_tail: u8 = 0;
        let mut prev_was_class_kw = false;
        while i < limit_all {
            if stop_at_script_close && self.starts_ci(i, b"</script") {
                let after = i + 8;
                if after < limit_all && (self.bytes[after].is_ascii_whitespace() || self.bytes[after] == b'>') {
                    break;
                }
            }
            let b = self.bytes[i];
            if b.is_ascii_whitespace() {
                i += 1;
                continue;
            }
            // 注释
            if !is_json && b == b'/' && i + 1 < limit_all {
                if self.bytes[i + 1] == b'/' {
                    let mut j = i + 2;
                    while j < limit_all && self.bytes[j] != b'\n' {
                        if stop_at_script_close && self.starts_ci(j, b"</script") {
                            break;
                        }
                        j += 1;
                    }
                    self.emit(i, j, KIND_COMMENT, STATE_COMMENT, 0);
                    prev_kind = KIND_COMMENT;
                    i = j;
                    continue;
                }
                if self.bytes[i + 1] == b'*' {
                    i = self.scan_block_comment(i, limit_all, b"*/", KIND_COMMENT, STATE_COMMENT);
                    prev_kind = KIND_COMMENT;
                    continue;
                }
            }
            // 字符串 / 模板串
            if b == b'"' || b == b'\'' || (!is_json && b == b'`') {
                let (end, flags) = self.scan_quoted(i, limit_all, b, b == b'`');
                let mut kind = KIND_STRING;
                if is_json {
                    // JSON 对象键：跳过空白后紧跟冒号
                    let mut k = end;
                    while k < limit_all && self.bytes[k].is_ascii_whitespace() {
                        k += 1;
                    }
                    if k < limit_all && self.bytes[k] == b':' {
                        kind = KIND_PROPERTY;
                    }
                }
                self.emit(i, end, kind, STATE_STRING, flags);
                prev_kind = kind;
                prev_tail = b'"';
                prev_was_class_kw = false;
                i = end;
                continue;
            }
            // 正则字面量（JS/TS）
            if !is_json && b == b'/' && self.can_start_regex(prev_kind, prev_tail) {
                let mut j = i + 1;
                let mut in_class = false;
                let mut closed = false;
                while j < limit_all {
                    let c = self.bytes[j];
                    if c == b'\\' {
                        j = (j + 2).min(limit_all);
                        continue;
                    }
                    if c == b'\n' {
                        break;
                    }
                    if c == b'[' {
                        in_class = true;
                    } else if c == b']' {
                        in_class = false;
                    } else if c == b'/' && !in_class {
                        j += 1;
                        closed = true;
                        break;
                    }
                    j += 1;
                }
                if closed {
                    while j < limit_all && self.bytes[j].is_ascii_alphabetic() {
                        j += 1;
                    }
                }
                self.emit(i, j, KIND_REGEXP, STATE_ROOT, if closed { 0 } else { FLAG_UNCLOSED });
                prev_kind = KIND_REGEXP;
                prev_tail = b'/';
                prev_was_class_kw = false;
                i = j;
                continue;
            }
            // 数字
            if b.is_ascii_digit() || (b == b'.' && i + 1 < limit_all && self.bytes[i + 1].is_ascii_digit()) {
                let mut j = i;
                if b == b'0' && j + 1 < limit_all && matches!(self.bytes[j + 1], b'x' | b'X' | b'b' | b'B' | b'o' | b'O') {
                    j += 2;
                    while j < limit_all && (self.bytes[j].is_ascii_hexdigit() || self.bytes[j] == b'_') {
                        j += 1;
                    }
                } else {
                    while j < limit_all && (self.bytes[j].is_ascii_digit() || self.bytes[j] == b'_') {
                        j += 1;
                    }
                    if j < limit_all && self.bytes[j] == b'.' {
                        j += 1;
                        while j < limit_all && (self.bytes[j].is_ascii_digit() || self.bytes[j] == b'_') {
                            j += 1;
                        }
                    }
                    if j < limit_all && matches!(self.bytes[j], b'e' | b'E') {
                        let mut k = j + 1;
                        if k < limit_all && matches!(self.bytes[k], b'+' | b'-') {
                            k += 1;
                        }
                        let ds = k;
                        while k < limit_all && self.bytes[k].is_ascii_digit() {
                            k += 1;
                        }
                        if k > ds {
                            j = k;
                        }
                    }
                }
                if j < limit_all && self.bytes[j] == b'n' {
                    j += 1;
                }
                self.emit(i, j, KIND_NUMBER, STATE_ROOT, 0);
                prev_kind = KIND_NUMBER;
                prev_tail = b'0';
                prev_was_class_kw = false;
                i = j;
                continue;
            }
            // 标识符 / 关键字
            if is_ident_start(b) {
                let mut j = i + 1;
                while j < limit_all && is_js_ident_part(self.bytes[j]) {
                    j += 1;
                }
                let w = &self.bytes[i..j];
                let mut next_non_ws = j;
                while next_non_ws < limit_all && self.bytes[next_non_ws].is_ascii_whitespace() {
                    next_non_ws += 1;
                }
                let followed_paren = next_non_ws < limit_all && self.bytes[next_non_ws] == b'(';
                let kind = if is_const_word(w) {
                    KIND_CONSTANT
                } else if is_ts_type(w) && !is_json {
                    KIND_TYPE
                } else if !is_json && is_js_keyword(w) {
                    KIND_KEYWORD
                } else if prev_was_class_kw {
                    KIND_CLASS
                } else if !is_json && followed_paren {
                    KIND_FUNCTION
                } else if b.is_ascii_uppercase() && !is_json {
                    KIND_TYPE
                } else {
                    KIND_VARIABLE
                };
                self.emit(i, j, kind, STATE_ROOT, 0);
                prev_was_class_kw = matches!(w, b"class" | b"extends");
                prev_kind = kind;
                prev_tail = self.bytes[j - 1];
                i = j;
                continue;
            }
            // 括号与分隔符
            if matches!(b, b'(' | b')' | b'[' | b']' | b'{' | b'}') {
                let (su, _) = self.emit(i, i + 1, KIND_DELIMITER, STATE_ROOT, 0);
                match b {
                    b'(' => self.push_bracket(b'(', su),
                    b'[' => self.push_bracket(b'[', su),
                    b'{' => self.push_bracket(b'{', su),
                    b')' => self.close_bracket(b'(', su),
                    b']' => self.close_bracket(b'[', su),
                    b'}' => self.close_bracket(b'{', su),
                    _ => {}
                }
                prev_kind = KIND_DELIMITER;
                prev_tail = b;
                prev_was_class_kw = false;
                i += 1;
                continue;
            }
            // 运算符
            if b"=+-*%<>!&|^~?:".contains(&b) {
                let mut j = i + 1;
                while j < limit_all && j - i < 4 && b"=+-*%<>!&|^~?:".contains(&self.bytes[j]) {
                    j += 1;
                }
                // => 后常跟表达式
                let tail = self.bytes[j - 1];
                self.emit(i, j, KIND_OPERATOR, STATE_ROOT, 0);
                prev_kind = KIND_OPERATOR;
                prev_tail = tail;
                prev_was_class_kw = false;
                i = j;
                continue;
            }
            // 其他标点（, ; . 等）
            self.emit(i, i + 1, KIND_DELIMITER, STATE_ROOT, 0);
            prev_kind = KIND_DELIMITER;
            prev_tail = b;
            prev_was_class_kw = false;
            i += 1;
        }
        i
    }

    /// CSS 词法；stop_at_style_close=true 时在 `</style` 前停止并返回该字节位置。
    fn lex_css(&mut self, start: usize, stop_at_style_close: bool) -> usize {
        let limit_all = self.bytes.len();
        let mut i = start;
        let mut brace_depth: usize = 0;
        let mut expect_value = false;
        while i < limit_all {
            if stop_at_style_close && self.starts_ci(i, b"</style") {
                let after = i + 7;
                if after < limit_all && (self.bytes[after].is_ascii_whitespace() || self.bytes[after] == b'>') {
                    break;
                }
            }
            let b = self.bytes[i];
            if b.is_ascii_whitespace() {
                i += 1;
                continue;
            }
            if b == b'/' && i + 1 < limit_all && self.bytes[i + 1] == b'*' {
                i = self.scan_block_comment(i, limit_all, b"*/", KIND_COMMENT, STATE_COMMENT);
                continue;
            }
            if b == b'"' || b == b'\'' {
                let (end, flags) = self.scan_quoted(i, limit_all, b, false);
                self.emit(i, end, KIND_STRING, STATE_STRING, flags);
                i = end;
                continue;
            }
            if self.starts_ci(i, b"<!--") {
                let mut j = i + 4;
                while j < limit_all && !self.starts_ci(j, b"-->") {
                    j += 1;
                }
                let end = if j < limit_all { (j + 3).min(limit_all) } else { limit_all };
                self.emit(i, end, KIND_COMMENT, STATE_COMMENT, 0);
                i = end;
                continue;
            }
            if b == b'{' {
                let (su, _) = self.emit(i, i + 1, KIND_DELIMITER, STATE_CSS_BLOCK, 0);
                self.push_bracket(b'{', su);
                brace_depth += 1;
                expect_value = false;
                i += 1;
                continue;
            }
            if b == b'}' {
                let (su, _) = self.emit(i, i + 1, KIND_DELIMITER, STATE_CSS_BLOCK, 0);
                self.close_bracket(b'{', su);
                brace_depth = brace_depth.saturating_sub(1);
                expect_value = false;
                i += 1;
                continue;
            }
            if b == b'(' || b == b'[' {
                let (su, _) = self.emit(i, i + 1, KIND_DELIMITER, STATE_ROOT, 0);
                self.push_bracket(b, su);
                i += 1;
                continue;
            }
            if b == b')' || b == b']' {
                let open = if b == b')' { b'(' } else { b'[' };
                let (su, _) = self.emit(i, i + 1, KIND_DELIMITER, STATE_ROOT, 0);
                self.close_bracket(open, su);
                i += 1;
                continue;
            }
            if b == b':' {
                self.emit(i, i + 1, KIND_OPERATOR, STATE_ROOT, 0);
                if brace_depth > 0 {
                    expect_value = true;
                }
                i += 1;
                continue;
            }
            if b == b';' || b == b',' {
                self.emit(i, i + 1, KIND_DELIMITER, STATE_ROOT, 0);
                if b == b';' {
                    expect_value = false;
                }
                i += 1;
                continue;
            }
            if b == b'@' {
                let mut j = i + 1;
                while j < limit_all && is_ident_part(self.bytes[j]) {
                    j += 1;
                }
                self.emit(i, j, KIND_KEYWORD, STATE_ROOT, 0);
                i = j;
                continue;
            }
            // CSS 变量 --foo 与 ID 选择器 / 颜色
            if b == b'#' {
                let mut j = i + 1;
                while j < limit_all && self.bytes[j].is_ascii_hexdigit() && j - i <= 8 {
                    j += 1;
                }
                if expect_value && j > i + 1 {
                    self.emit(i, j, KIND_NUMBER, STATE_ROOT, 0);
                } else {
                    // 完整标识符选择器（含 - 与非 hex 字母）
                    j = i + 1;
                    while j < limit_all && is_ident_part(self.bytes[j]) {
                        j += 1;
                    }
                    self.emit(i, j, KIND_SELECTOR, STATE_CSS_SELECTOR, 0);
                }
                i = j;
                continue;
            }
            if is_ident_start(b) || (b == b'-' && i + 1 < limit_all && (self.bytes[i + 1] == b'-' || is_ident_start(self.bytes[i + 1]))) {
                let mut j = i + 1;
                while j < limit_all && is_ident_part(self.bytes[j]) {
                    j += 1;
                }
                let word = &self.bytes[i..j];
                let mut k = j;
                while k < limit_all && self.bytes[k].is_ascii_whitespace() {
                    k += 1;
                }
                let followed_colon = k < limit_all && self.bytes[k] == b':';
                let kind = if brace_depth == 0 || !expect_value {
                    if brace_depth > 0 && followed_colon {
                        KIND_PROPERTY
                    } else {
                        KIND_SELECTOR
                    }
                } else if k < limit_all && self.bytes[k] == b'(' {
                    if word.eq_ignore_ascii_case(b"url") {
                        // url(...) 整体按字符串 token 处理
                        let mut u = k + 1;
                        while u < limit_all && self.bytes[u] != b')' {
                            u += 1;
                        }
                        let end = (u + 1).min(limit_all);
                        self.emit(i, end, KIND_STRING, STATE_STRING, if u < limit_all { 0 } else { FLAG_UNCLOSED });
                        i = end;
                        continue;
                    }
                    KIND_FUNCTION
                } else if word.eq_ignore_ascii_case(b"!important") {
                    KIND_KEYWORD
                } else {
                    KIND_ATTR_VALUE
                };
                let state = if brace_depth > 0 { STATE_CSS_BLOCK } else { STATE_CSS_SELECTOR };
                self.emit(i, j, kind, state, 0);
                i = j;
                continue;
            }
            // !important 以 ! 起始
            if b == b'!' && self.starts_ci(i, b"!important") {
                self.emit(i, i + 10, KIND_KEYWORD, STATE_CSS_BLOCK, 0);
                i += 10;
                continue;
            }
            // 数字与带单位数值
            if b.is_ascii_digit() || (b == b'.' && i + 1 < limit_all && self.bytes[i + 1].is_ascii_digit()) {
                let mut j = i;
                while j < limit_all && (self.bytes[j].is_ascii_digit() || self.bytes[j] == b'.' || self.bytes[j] == b'%') {
                    j += 1;
                }
                while j < limit_all && (self.bytes[j].is_ascii_alphabetic() || self.bytes[j] == b'_') {
                    j += 1;
                }
                self.emit(i, j, KIND_NUMBER, STATE_ROOT, 0);
                i = j;
                continue;
            }
            if b == b'.' {
                // .class 选择器
                let mut j = i + 1;
                while j < limit_all && is_ident_part(self.bytes[j]) {
                    j += 1;
                }
                if j > i + 1 {
                    self.emit(i, j, KIND_CLASS, STATE_CSS_SELECTOR, 0);
                    i = j;
                    continue;
                }
            }
            if b"=~|>+*-".contains(&b) {
                self.emit(i, i + 1, KIND_OPERATOR, STATE_ROOT, 0);
            } else {
                self.emit(i, i + 1, KIND_DELIMITER, STATE_ROOT, 0);
            }
            i += 1;
        }
        i
    }

    /// HTML 词法：标签/属性/注释/实体 + `<script>` 内嵌 JS + `<style>` 内嵌 CSS。
    fn lex_html(&mut self) {
        let len = self.bytes.len();
        let mut i = 0usize;
        while i < len {
            let b = self.bytes[i];
            if b != b'<' {
                // 文本区间：直到下一个 '<'
                let text_start = i;
                while i < len && self.bytes[i] != b'<' {
                    i += 1;
                }
                // 把文本区间中的 &entity; 拆成 ENTITY，其余非空白按 PLAIN
                let mut p = text_start;
                while p < i {
                    if self.bytes[p].is_ascii_whitespace() {
                        p += 1;
                        continue;
                    }
                    if self.bytes[p] == b'&' {
                        let mut e = p + 1;
                        while e < i && e - p < 32 && (self.bytes[e].is_ascii_alphanumeric() || self.bytes[e] == b'#') {
                            e += 1;
                        }
                        if e < i && self.bytes[e] == b';' && e > p + 1 {
                            self.emit(p, e + 1, KIND_ENTITY, STATE_ROOT, 0);
                            p = e + 1;
                            continue;
                        }
                    }
                    let s = p;
                    // 裸 '&'（非合法实体）必须至少前进 1 字节，否则纯文本循环条件在 '&' 处为假导致死循环
                    if self.bytes[p] == b'&' {
                        p += 1;
                    }
                    while p < i && !self.bytes[p].is_ascii_whitespace() && self.bytes[p] != b'&' {
                        p += 1;
                    }
                    self.emit(s, p, KIND_PLAIN, STATE_ROOT, 0);
                }
                continue;
            }
            // 注释 <!-- ... -->
            if self.starts_ci(i, b"<!--") {
                let mut j = i + 4;
                while j < len && !self.starts_ci(j, b"-->") {
                    j += 1;
                }
                let end = if j < len { (j + 3).min(len) } else { len };
                let (su, eu) = self.emit(i, end, KIND_COMMENT, STATE_COMMENT, if j < len { 0 } else { FLAG_UNCLOSED });
                self.comment_spans.push((su, eu));
                i = end;
                continue;
            }
            // <!DOCTYPE ...> 或 <?xml ...>
            if i + 1 < len && (self.bytes[i + 1] == b'!' || self.bytes[i + 1] == b'?') {
                let mut j = i + 2;
                while j < len && self.bytes[j] != b'>' {
                    j += 1;
                }
                let end = if j < len { j + 1 } else { len };
                self.emit(i, end, KIND_META, STATE_TAG, if j < len { 0 } else { FLAG_UNCLOSED });
                i = end;
                continue;
            }
            // 开始标签或结束标签
            let is_close = i + 1 < len && self.bytes[i + 1] == b'/';
            let name_start = if is_close { i + 2 } else { i + 1 };
            if name_start < len && self.bytes[name_start].is_ascii_alphabetic() {
                let (open_start_u16, _) = self.emit(i, name_start, KIND_TAG_PUNCT, STATE_TAG, 0);
                let mut j = name_start + 1;
                while j < len && (self.bytes[j].is_ascii_alphanumeric() || matches!(self.bytes[j], b':' | b'_' | b'-')) {
                    j += 1;
                }
                let tag_name_lower = self.bytes[name_start..j].to_ascii_lowercase();
                self.emit(name_start, j, KIND_TAG, STATE_TAG, 0);
                let mut cursor = j;
                let mut self_closing = false;
                let mut closed = false;
                while cursor < len {
                    let c = self.bytes[cursor];
                    if c.is_ascii_whitespace() {
                        cursor += 1;
                        continue;
                    }
                    if c == b'/' && cursor + 1 < len && self.bytes[cursor + 1] == b'>' {
                        self.emit(cursor, cursor + 2, KIND_TAG_PUNCT, STATE_TAG, 0);
                        cursor += 2;
                        self_closing = true;
                        closed = true;
                        break;
                    }
                    if c == b'>' {
                        self.emit(cursor, cursor + 1, KIND_TAG_PUNCT, STATE_TAG, 0);
                        cursor += 1;
                        closed = true;
                        break;
                    }
                    if c == b'=' {
                        self.emit(cursor, cursor + 1, KIND_OPERATOR, STATE_TAG, 0);
                        cursor += 1;
                        while cursor < len && self.bytes[cursor].is_ascii_whitespace() {
                            cursor += 1;
                        }
                        if cursor < len && (self.bytes[cursor] == b'"' || self.bytes[cursor] == b'\'') {
                            let q = self.bytes[cursor];
                            let mut e = cursor + 1;
                            while e < len && self.bytes[e] != q {
                                e += 1;
                            }
                            let end = if e < len { e + 1 } else { e };
                            self.emit(cursor, end, KIND_STRING, STATE_STRING, if e < len { 0 } else { FLAG_UNCLOSED });
                            cursor = end;
                        } else {
                            let vs = cursor;
                            while cursor < len && !self.bytes[cursor].is_ascii_whitespace() && self.bytes[cursor] != b'>' {
                                cursor += 1;
                            }
                            self.emit(vs, cursor, KIND_ATTR_VALUE, STATE_TAG, 0);
                        }
                        continue;
                    }
                    // 属性名
                    let attr_s = cursor;
                    while cursor < len && !self.bytes[cursor].is_ascii_whitespace()
                        && !matches!(self.bytes[cursor], b'=' | b'>' | b'/')
                    {
                        cursor += 1;
                    }
                    if cursor > attr_s {
                        self.emit(attr_s, cursor, KIND_ATTR_NAME, STATE_TAG, 0);
                    } else {
                        cursor += 1;
                    }
                }
                let tag_end_u16 = self.u16_at(cursor);
                i = cursor;
                let is_void = is_void_tag(&tag_name_lower) || self_closing;
                if !closed {
                    if !is_close && !is_void {
                        self.html_stack.push((tag_name_lower, open_start_u16, tag_end_u16));
                    }
                    break;
                }
                if is_close {
                    // 在栈中查找最近同名标签
                    let mut found: Option<usize> = None;
                    for k in (0..self.html_stack.len()).rev() {
                        if self.html_stack[k].0 == tag_name_lower {
                            found = Some(k);
                            break;
                        }
                    }
                    if let Some(k) = found {
                        // 未闭合的内层标签先收尾为叶子
                        while self.html_stack.len() > k + 1 {
                            if let Some((_, s0, s1)) = self.html_stack.pop() {
                                self.tag_pairs.extend_from_slice(&[s0, s1, 0, 0]);
                            }
                        }
                        if let Some((_, s0, s1)) = self.html_stack.pop() {
                            self.tag_pairs.extend_from_slice(&[s0, s1, open_start_u16, tag_end_u16]);
                        }
                    } else {
                        self.unmatched.extend_from_slice(&[open_start_u16, 3]);
                    }
                    continue;
                }
                if is_void {
                    self.tag_pairs.extend_from_slice(&[open_start_u16, tag_end_u16, 0, 0]);
                    continue;
                }
                // 非 void 开放标签入栈，并对 script / style 进入内嵌语言扫描
                let is_script = tag_name_lower == b"script";
                let is_style = tag_name_lower == b"style";
                self.html_stack.push((tag_name_lower, open_start_u16, tag_end_u16));
                if is_script {
                    i = self.lex_js(i, true, "javascript");
                } else if is_style {
                    i = self.lex_css(i, true);
                }
                continue;
            }
            // 非合法标签起始的 '<' 按普通文本
            self.emit(i, i + 1, KIND_PLAIN, STATE_ROOT, 0);
            i += 1;
        }
        // 收尾栈中未闭合标签（如 EOF 或 <script> 未闭合）
        let open_rest = std::mem::take(&mut self.html_stack);
        for (_, s0, s1) in open_rest {
            self.tag_pairs.extend_from_slice(&[s0, s1, 0, 0]);
        }
        let mut pairs: Vec<[u32; 4]> = self
            .tag_pairs
            .chunks_exact(4)
            .map(|c| [c[0], c[1], c[2], c[3]])
            .collect();
        pairs.sort_by(|a, b| a[0].cmp(&b[0]).then(b[3].cmp(&a[3])));
        self.tag_pairs.clear();
        for p in pairs {
            self.tag_pairs.extend_from_slice(&p);
        }
    }

    fn build_folds(&self) -> Vec<u32> {
        let mut entries: Vec<(u32, u32, u32)> = Vec::new();
        // 1. 注释折叠
        for &(s, e) in &self.comment_spans {
            let sl = line_of_u16(&self.line_starts, s);
            let el = line_of_u16(&self.line_starts, e.saturating_sub(1).max(s));
            if el > sl {
                entries.push((sl, el, 1));
            }
        }
        // 2. HTML 标签配对折叠
        for pair in self.tag_pairs.chunks_exact(4) {
            if pair[2] > 0 {
                let sl = line_of_u16(&self.line_starts, pair[0]);
                let el = line_of_u16(&self.line_starts, pair[3].saturating_sub(1));
                if el > sl {
                    entries.push((sl, el, 2));
                }
            }
        }
        // 3. #region / #endregion 与缩进折叠
        let line_count = self.line_byte_starts.len();
        let mut region_stack: Vec<u32> = Vec::new();
        let mut indent_stack: Vec<(usize, u32)> = Vec::new();
        let mut last_nonblank: Option<u32> = None;
        for line_idx in 0..line_count {
            let bs = self.line_byte_starts[line_idx];
            let be = if line_idx + 1 < line_count {
                self.line_byte_starts[line_idx + 1]
            } else {
                self.bytes.len()
            };
            let raw = &self.bytes[bs..be];
            let mut indent = 0usize;
            let mut first_non_ws: Option<usize> = None;
            for (k, &c) in raw.iter().enumerate() {
                if c == b' ' {
                    indent += 1;
                } else if c == b'\t' {
                    indent += 4;
                } else if c != b'\r' && c != b'\n' {
                    first_non_ws = Some(k);
                    break;
                }
            }
            let Some(fnw) = first_non_ws else { continue };
            let trimmed = &raw[fnw..];
            let lnum = line_idx as u32;
            let is_region_start = trimmed.starts_with(b"#region")
                || trimmed.starts_with(b"// #region") || trimmed.starts_with(b"//#region")
                || trimmed.starts_with(b"/* #region") || trimmed.starts_with(b"<!-- #region");
            let is_region_end = trimmed.starts_with(b"#endregion")
                || trimmed.starts_with(b"// #endregion") || trimmed.starts_with(b"//#endregion")
                || trimmed.starts_with(b"/* #endregion") || trimmed.starts_with(b"<!-- #endregion");
            if is_region_start {
                region_stack.push(lnum);
            } else if is_region_end {
                if let Some(rs) = region_stack.pop() {
                    if lnum > rs {
                        entries.push((rs, lnum, 3));
                    }
                }
            }
            while let Some(&(top_indent, start_l)) = indent_stack.last() {
                if indent <= top_indent {
                    indent_stack.pop();
                    let end_l = last_nonblank.unwrap_or(lnum.saturating_sub(1));
                    if end_l > start_l {
                        entries.push((start_l, end_l, 0));
                    }
                } else {
                    break;
                }
            }
            indent_stack.push((indent, lnum));
            last_nonblank = Some(lnum);
        }
        let end_line = line_count.saturating_sub(1) as u32;
        while let Some((_, start_l)) = indent_stack.pop() {
            let end_l = last_nonblank.unwrap_or(end_line);
            if end_l > start_l {
                entries.push((start_l, end_l, 0));
            }
        }
        while let Some(rs) = region_stack.pop() {
            if end_line > rs {
                entries.push((rs, end_line, 3));
            }
        }
        // 按起始行升序、结束行降序排序（与 VS Code 折叠范围排序一致）
        entries.sort_by(|a, b| a.0.cmp(&b.0).then(b.1.cmp(&a.1)));
        entries.dedup_by(|a, b| a.0 == b.0 && a.1 == b.1);
        let mut out = Vec::with_capacity(entries.len() * 3);
        for (s, e, k) in entries {
            out.extend_from_slice(&[s, e, k]);
        }
        out
    }
}

fn bracket_kind(ch: u8) -> u32 {
    match ch {
        b'(' => 0,
        b'[' => 1,
        _ => 2,
    }
}

pub fn normalize_language(raw: &str) -> &'static str {
    let lower = raw.to_ascii_lowercase();
    if lower.contains('.') && !matches!(lower.as_str(), "json") {
        if let Some(ext) = lower.rsplit('.').next() {
            return normalize_language(ext);
        }
    }
    match lower.as_str() {
        "html" | "htm" | "vue" | "svelte" | "xml" | "svg" => "html",
        "css" | "scss" | "less" => "css",
        "ts" | "tsx" | "typescript" => "typescript",
        "json" | "jsonc" => "json",
        _ => "javascript",
    }
}

struct InternalScan {
    tokens: Vec<u32>,
    line_starts: Vec<u32>,
    brackets: Vec<u32>,
    unmatched: Vec<u32>,
    tag_pairs: Vec<u32>,
    folds: Vec<u32>,
    kind_counts: Vec<u32>,
    line_count: u32,
    truncated: bool,
    elapsed_ms: f64,
}

fn run_scan(source: &str, language: &str, max_tokens: u32) -> InternalScan {
    let started_ms = now_millis();
    let lang = normalize_language(language);
    let max = if max_tokens == 0 { DEFAULT_MAX_TOKENS } else { max_tokens as usize };
    let mut scanner = Scanner::new(source, max);
    match lang {
        "html" => scanner.lex_html(),
        "css" => {
            scanner.lex_css(0, false);
        }
        _ => {
            scanner.lex_js(0, false, lang);
        }
    }
    scanner.finish_brackets();
    let line_count = scanner.line_starts.len() as u32;
    let folds = scanner.build_folds();
    let elapsed_ms = (now_millis() - started_ms).max(0.0);
    InternalScan {
        tokens: scanner.tokens,
        line_starts: scanner.line_starts,
        brackets: scanner.brackets,
        unmatched: scanner.unmatched,
        tag_pairs: scanner.tag_pairs,
        folds,
        kind_counts: scanner.kind_counts,
        line_count,
        truncated: scanner.truncated,
        elapsed_ms,
    }
}

pub fn tokenize(source: &str, language: &str, max_tokens: u32) -> NativeCodeTokenizeResult {
    let scan = run_scan(source, language, max_tokens);
    let token_count = (scan.tokens.len() / 4) as u32;
    NativeCodeTokenizeResult {
        tokens: Uint32Array::new(scan.tokens),
        line_starts: Uint32Array::new(scan.line_starts),
        brackets: Uint32Array::new(scan.brackets),
        unmatched: Uint32Array::new(scan.unmatched),
        tag_pairs: Uint32Array::new(scan.tag_pairs),
        folds: Uint32Array::new(scan.folds),
        kind_counts: Uint32Array::new(scan.kind_counts),
        token_count,
        line_count: scan.line_count,
        truncated: scan.truncated,
        elapsed_ms: scan.elapsed_ms,
    }
}

#[cfg(not(target_arch = "wasm32"))]
#[napi(js_name = "codeTokenize")]
pub fn code_tokenize(source: String, language: String, max_tokens: Option<u32>) -> NativeCodeTokenizeResult {
    tokenize(&source, &language, max_tokens.unwrap_or(0))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn u16_to_byte(src: &str, target: u32) -> usize {
        let mut u = 0u32;
        for (b, ch) in src.char_indices() {
            if u >= target {
                return b;
            }
            u += ch.len_utf16() as u32;
        }
        src.len()
    }

    fn slice(src: &str, s: u32, e: u32) -> &str {
        &src[u16_to_byte(src, s)..u16_to_byte(src, e)]
    }

    #[test]
    fn html_embeds_script_style_and_utf16_positions() {
        let src = "<div id=\"a\">\n中😀\n</div>\n<script>\nconst x = 'hi';\n</script>\n<style>\n.a{color:red}\n</style>";
        let out = run_scan(src, "html", 0);
        let toks = &out.tokens;
        assert_eq!(toks.len() % 4, 0);
        let mut found_script_kw = false;
        let mut found_color_prop = false;
        for t in toks.chunks_exact(4) {
            let text = slice(src, t[0], t[1]);
            let kind = t[2] & 0xffff;
            assert!(!text.is_empty());
            if text == "const" {
                assert_eq!(kind, KIND_KEYWORD);
                found_script_kw = true;
            }
            if text == "color" {
                assert_eq!(kind, KIND_PROPERTY);
                found_color_prop = true;
            }
        }
        assert!(found_script_kw);
        assert!(found_color_prop);
        assert!(out.tag_pairs.len() >= 3 * 4);
        assert!(out.folds.len() >= 3 * 3);
    }

    #[test]
    fn html_bare_ampersand_never_loops_or_emits_empty_tokens() {
        let samples = [
            "&",
            "& ",
            "<p>AT&T 版权 & 许可 &copy 无分号 &amp; 正规实体</p>",
            "x & \"引号\" &<> <div title=\"a&b\">尾&</div>&",
            "&&&a&",
        ];
        for src in samples {
            let out = run_scan(src, "html", 0);
            assert!(out.tokens.len() > 0 || src.is_empty());
            for t in out.tokens.chunks_exact(4) {
                assert!(t[1] > t[0], "bare '&' 不得发射空 token: {:?}", t);
            }
            assert_eq!(slice(src, out.tokens[0], out.tokens[1]).chars().count() > 0, true);
        }
    }

    #[test]
    fn brackets_ignore_strings_comments_and_color_by_depth() {
        let src = "const s = \"(((\"; // ]\nfn_a([1, {x: 2}]);";
        let out = run_scan(src, "javascript", 0);
        assert!(out.unmatched.is_empty(), "unmatched should be empty, got {:?}", out.unmatched);
        let brackets = &out.brackets;
        assert_eq!(brackets.len() % 4, 0);
        assert!(brackets.len() >= 3 * 4);
        assert_eq!(brackets[3], 0);
        assert_eq!(brackets[7], 1);
        assert_eq!(brackets[11], 2);
    }

    #[test]
    fn json_keys_and_region_folds() {
        let src = "// #region 配置\n{\n  \"name\": \"web\", \"n\": 12\n}\n// #endregion\n";
        let out = run_scan(src, "json", 0);
        assert!(out.folds.chunks_exact(3).any(|f| f[2] == 3));
        let toks = &out.tokens;
        assert!(toks.chunks_exact(4).any(|t| t[2] & 0xffff == KIND_PROPERTY));
        assert!(toks.chunks_exact(4).any(|t| t[2] & 0xffff == KIND_NUMBER));
    }
}
