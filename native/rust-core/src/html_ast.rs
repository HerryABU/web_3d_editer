//! Rust 原生 HTML 结构索引器：单遍字节扫描，输出带 UTF-16 源码区间的扁平 AST 记录 JSON。
//! 与 C++ 源码补丁器、Node.js/V8 WHATWG 树构建器组成三层 AST 内核。

const VOID_TAGS: &[&str] = &[
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
    "param", "source", "track", "wbr",
];
const MAX_RECORDS: usize = 200_000;
const MAX_DIAGNOSTICS: usize = 100;

fn is_void(name: &str) -> bool {
    VOID_TAGS.contains(&name)
}

fn u16_len(byte: u8) -> usize {
    if (byte & 0xc0) == 0x80 { 0 } else if byte >= 0xf0 { 2 } else { 1 }
}

fn json_escape(input: &str, out: &mut String) {
    for ch in input.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
}

fn decode_entities(value: &str) -> String {
    value
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
}

struct Attr {
    name: String,
    value: String,
    start: usize,
    end: usize,
}

struct Record {
    kind: &'static str,
    name: String,
    start: usize,
    end: usize,
    start_tag_start: usize,
    start_tag_end: usize,
    end_tag_start: usize,
    end_tag_end: usize,
    depth: usize,
    self_closing: bool,
    attrs: Vec<Attr>,
}

fn parse_attrs(raw: &str, tag_start_u16: usize, tag_start_byte: usize, bytes: &[u8]) -> Vec<Attr> {
    let mut attrs = Vec::new();
    let mut i = 0usize;
    let raw_bytes = raw.as_bytes();
    while i < raw_bytes.len() {
        while i < raw_bytes.len() && (raw_bytes[i] as char).is_ascii_whitespace() { i += 1; }
        if i >= raw_bytes.len() { break; }
        let name_start = i;
        while i < raw_bytes.len() && !matches!(raw_bytes[i], b' ' | b'\t' | b'\r' | b'\n' | b'=' | b'/') {
            i += 1;
        }
        if i == name_start { i += 1; continue; }
        let name = raw[name_start..i].to_ascii_lowercase();
        while i < raw_bytes.len() && (raw_bytes[i] as char).is_ascii_whitespace() { i += 1; }
        let mut value = String::new();
        if i < raw_bytes.len() && raw_bytes[i] == b'=' {
            i += 1;
            while i < raw_bytes.len() && (raw_bytes[i] as char).is_ascii_whitespace() { i += 1; }
            let quote = if i < raw_bytes.len() && (raw_bytes[i] == b'"' || raw_bytes[i] == b'\'') {
                let q = raw_bytes[i];
                i += 1;
                Some(q)
            } else { None };
            let value_start = i;
            if let Some(q) = quote {
                while i < raw_bytes.len() && raw_bytes[i] != q { i += 1; }
            } else {
                while i < raw_bytes.len() && !matches!(raw_bytes[i], b' ' | b'\t' | b'\r' | b'\n' | b'>') {
                    i += 1;
                }
            }
            value = decode_entities(&raw[value_start..i]);
            if quote.is_some() && i < raw_bytes.len() { i += 1; }
        }
        let abs_start_byte = tag_start_byte + name_start;
        let abs_end_byte = tag_start_byte + i;
        let mut u16_at = tag_start_u16;
        for b in &bytes[tag_start_byte..abs_start_byte.min(bytes.len())] { u16_at += u16_len(*b); }
        let mut u16_end = u16_at;
        for b in &bytes[abs_start_byte.min(bytes.len())..abs_end_byte.min(bytes.len())] { u16_end += u16_len(*b); }
        attrs.push(Attr { name, value, start: u16_at, end: u16_end });
    }
    attrs
}

/// 快速 HTML 结构索引：返回 UTF-16 偏移的扁平节点 JSON（nodes / diagnostics / stats）。
/// 始终按 UTF-8 字节边界扫描，纯 ASCII 标签名与属性名保证中文/表情不越界。
pub fn index(source: &str) -> String {
    let bytes = source.as_bytes();
    let len = bytes.len();
    let mut records: Vec<Record> = Vec::new();
    let mut stack: Vec<(String, usize)> = Vec::new();
    let mut diagnostics: Vec<(usize, String)> = Vec::new();
    let mut i = 0usize;
    let mut u16_pos = 0usize;
    let mut max_depth = 0usize;

    while i < len {
        let lt = match bytes[i..].iter().position(|b| *b == b'<') {
            Some(off) => i + off,
            None => break,
        };
        u16_pos += bytes[i..lt].iter().map(|b| u16_len(*b)).sum::<usize>();
        i = lt;
        let lt_u16 = u16_pos;

        if bytes[i..].starts_with(b"<!--") {
            let end = bytes[i + 4..].windows(3).position(|w| w == b"-->").map(|p| i + 4 + p + 3);
            match end {
                Some(e) => {
                    let delta: usize = bytes[i..e].iter().map(|b| u16_len(*b)).sum();
                    u16_pos += delta;
                    i = e;
                }
                None => {
                    if diagnostics.len() < MAX_DIAGNOSTICS { diagnostics.push((lt_u16, "html-comment-unclosed".into())); }
                    break;
                }
            }
            continue;
        }
        if bytes[i..].starts_with(b"<!") || bytes[i..].starts_with(b"<?") {
            let end = bytes[i + 2..].iter().position(|b| *b == b'>').map(|p| i + 2 + p + 1);
            match end {
                Some(e) => {
                    u16_pos += bytes[i..e].iter().map(|b| u16_len(*b)).sum::<usize>();
                    i = e;
                }
                None => break,
            }
            continue;
        }

        let mut j = i + 1;
        let is_closing = j < len && bytes[j] == b'/';
        if is_closing { j += 1; }
        let name_start = j;
        while j < len && (bytes[j].is_ascii_alphanumeric() || matches!(bytes[j], b':' | b'_' | b'-')) {
            j += 1;
        }
        if j == name_start {
            u16_pos += 1;
            i += 1;
            continue;
        }
        let name = source[name_start..j].to_ascii_lowercase();

        let mut quote: Option<u8> = None;
        let mut end = None;
        let mut k = j;
        while k < len {
            let b = bytes[k];
            if let Some(q) = quote {
                if b == q { quote = None; }
            } else if b == b'"' || b == b'\'' {
                quote = Some(b);
            } else if b == b'>' {
                end = Some(k);
                break;
            }
            k += 1;
        }
        let tag_end = match end {
            Some(e) => e + 1,
            None => {
                if diagnostics.len() < MAX_DIAGNOSTICS { diagnostics.push((lt_u16, "html-tag-unclosed".into())); }
                break;
            }
        };
        let tag_u16_end = lt_u16 + bytes[i..tag_end].iter().map(|b| u16_len(*b)).sum::<usize>();
        let raw_attrs = &source[j..tag_end - 1];

        if is_closing {
            if let Some(pos) = stack.iter().rposition(|(open, _)| open == &name) {
                let rec_idx = stack[pos].1;
                let rec = &mut records[rec_idx];
                rec.end_tag_start = lt_u16;
                rec.end_tag_end = tag_u16_end;
                rec.end = tag_u16_end;
                stack.truncate(pos);
            } else if diagnostics.len() < MAX_DIAGNOSTICS {
                diagnostics.push((lt_u16, "html-extra-close-tag".into()));
            }
        } else if records.len() < MAX_RECORDS {
            let self_closing = raw_attrs.ends_with('/') || is_void(&name);
            let attrs = parse_attrs(raw_attrs, lt_u16 + (j - i), j, bytes);
            let depth = stack.len();
            if depth > max_depth { max_depth = depth; }
            records.push(Record {
                kind: "element",
                name: name.clone(),
                start: lt_u16,
                end: tag_u16_end,
                start_tag_start: lt_u16,
                start_tag_end: tag_u16_end,
                end_tag_start: 0,
                end_tag_end: 0,
                depth,
                self_closing,
                attrs,
            });
            let rec_idx = records.len() - 1;
            if !self_closing { stack.push((name, rec_idx)); }
        }
        u16_pos = tag_u16_end;
        i = tag_end;
    }
    for (open, rec_idx) in stack {
        records[rec_idx].end = u16_pos;
        if diagnostics.len() < MAX_DIAGNOSTICS {
            diagnostics.push((records[rec_idx].start, format!("html-unclosed:{open}")));
        }
    }

    let mut out = String::with_capacity(records.len() * 96 + 128);
    out.push_str("{\"nodes\":[");
    for (idx, rec) in records.iter().enumerate() {
        if idx > 0 { out.push(','); }
        out.push_str("{\"kind\":\"");
        out.push_str(rec.kind);
        out.push_str("\",\"name\":\"");
        json_escape(&rec.name, &mut out);
        out.push_str("\",\"start\":");
        out.push_str(&rec.start.to_string());
        out.push_str(",\"end\":");
        out.push_str(&rec.end.to_string());
        out.push_str(",\"startTagStart\":");
        out.push_str(&rec.start_tag_start.to_string());
        out.push_str(",\"startTagEnd\":");
        out.push_str(&rec.start_tag_end.to_string());
        out.push_str(",\"endTagStart\":");
        out.push_str(&rec.end_tag_start.to_string());
        out.push_str(",\"endTagEnd\":");
        out.push_str(&rec.end_tag_end.to_string());
        out.push_str(",\"depth\":");
        out.push_str(&rec.depth.to_string());
        out.push_str(",\"selfClosing\":");
        out.push_str(if rec.self_closing { "true" } else { "false" });
        out.push_str(",\"attrs\":[");
        for (a_idx, attr) in rec.attrs.iter().enumerate() {
            if a_idx > 0 { out.push(','); }
            out.push_str("{\"name\":\"");
            json_escape(&attr.name, &mut out);
            out.push_str("\",\"value\":\"");
            json_escape(&attr.value, &mut out);
            out.push_str("\",\"start\":");
            out.push_str(&attr.start.to_string());
            out.push_str(",\"end\":");
            out.push_str(&attr.end.to_string());
            out.push('}');
        }
        out.push_str("]}");
    }
    out.push_str("],\"diagnostics\":[");
    for (d_idx, (offset, code)) in diagnostics.iter().enumerate() {
        if d_idx > 0 { out.push(','); }
        out.push_str("{\"offset\":");
        out.push_str(&offset.to_string());
        out.push_str(",\"code\":\"");
        json_escape(code, &mut out);
        out.push_str("\"}");
    }
    out.push_str("],\"stats\":{\"nodes\":");
    out.push_str(&records.len().to_string());
    out.push_str(",\"maxDepth\":");
    out.push_str(&max_depth.to_string());
    out.push_str(",\"bytes\":");
    out.push_str(&len.to_string());
    out.push_str(",\"truncated\":");
    out.push_str(if records.len() >= MAX_RECORDS { "true" } else { "false" });
    out.push_str("}}");
    out
}
