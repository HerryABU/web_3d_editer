use napi_derive::napi;

const ADDON_VERSION: &str = "0.1.0";
const PREVIEW_MAX_CHARS: usize = 120;

#[napi(object)]
pub struct SearchHit {
    pub line: u32,
    pub column: u32,
    pub preview: String,
}

#[napi(js_name = "addonVersion")]
pub fn addon_version() -> String {
    ADDON_VERSION.to_string()
}

/// FNV-1a 64 位哈希（UTF-8 字节），返回 16 位小写十六进制。
/// 与 packages/native-bridge/src/fallback.ts 的 fnv1a64HexFallback 保持一致。
#[napi(js_name = "fnv1a64Hex")]
pub fn fnv1a64_hex(input: String) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in input.as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{hash:016x}")
}

fn build_preview(line: &str) -> String {
    line.trim().chars().take(PREVIEW_MAX_CHARS).collect()
}

/// 逐行检索文本，返回所有非重叠命中（行号 / 列号从 1 开始，列为 UTF-16 码元偏移）。
/// 语义与 packages/native-bridge/src/fallback.ts 的 searchTextFallback 对齐。
#[napi(js_name = "searchText")]
pub fn search_text(text: String, query: String, case_sensitive: bool) -> Vec<SearchHit> {
    if query.is_empty() {
        return Vec::new();
    }
    let needle = if case_sensitive {
        query
    } else {
        query.to_lowercase()
    };
    let mut hits = Vec::new();
    for (index, raw_line) in text.split('\n').enumerate() {
        let line = raw_line.strip_suffix('\r').unwrap_or(raw_line);
        let haystack = if case_sensitive {
            line.to_string()
        } else {
            line.to_lowercase()
        };
        let mut from = 0usize;
        while from <= haystack.len() {
            let Some(found) = haystack[from..].find(&needle) else {
                break;
            };
            let byte_index = from + found;
            let column = haystack[..byte_index].encode_utf16().count() as u32 + 1;
            hits.push(SearchHit {
                line: index as u32 + 1,
                column,
                preview: build_preview(line),
            });
            from = byte_index + needle.len().max(1);
        }
    }
    hits
}
