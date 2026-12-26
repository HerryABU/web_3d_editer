use napi_derive::napi;

const ADDON_VERSION: &str = "0.2.0";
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

use napi::bindgen_prelude::Uint8Array;
use napi::{Error, Result};

#[napi(object)]
pub struct ZipIndexEntry {
    pub path: String,
    pub method: u16,
    pub compressed_size: u32,
    pub uncompressed_size: u32,
    pub crc32: u32,
    pub local_header_offset: u32,
}

fn u16_le(bytes: &[u8], offset: usize) -> Option<u16> {
    let slice = bytes.get(offset..offset + 2)?;
    Some(u16::from_le_bytes([slice[0], slice[1]]))
}

fn u32_le(bytes: &[u8], offset: usize) -> Option<u32> {
    let slice = bytes.get(offset..offset + 4)?;
    Some(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

/// 快速解析 .ggb（ZIP）中央目录，返回条目索引（不解压）。
/// 与 packages/native-bridge/src/fallback.ts 的 ggbZipIndexFallback 语义一致。
#[napi(js_name = "ggbZipIndex")]
pub fn ggb_zip_index(bytes: Uint8Array) -> Result<Vec<ZipIndexEntry>> {
    let data: &[u8] = &bytes;
    if data.len() < 22 {
        return Err(Error::from_reason("不是有效的 ZIP：长度不足"));
    }
    let min_eocd = data.len().saturating_sub(22 + 65535);
    let mut eocd = None;
    for pos in (min_eocd..=data.len() - 22).rev() {
        if data[pos..pos + 4] == [0x50, 0x4b, 0x05, 0x06] {
            let comment_len = u16_le(data, pos + 20).unwrap_or(0) as usize;
            if pos + 22 + comment_len == data.len() {
                eocd = Some(pos);
                break;
            }
        }
    }
    let eocd = eocd.ok_or_else(|| Error::from_reason("未找到 ZIP 中央目录结束记录（EOCD）"))?;
    let count = u16_le(data, eocd + 10).unwrap_or(0) as usize;
    let cd_size = u32_le(data, eocd + 12).unwrap_or(0) as usize;
    let cd_offset = u32_le(data, eocd + 16).unwrap_or(0) as usize;
    if cd_offset + cd_size > data.len() {
        return Err(Error::from_reason("ZIP 中央目录超出文件范围"));
    }

    let mut entries = Vec::with_capacity(count);
    let mut pos = cd_offset;
    for _ in 0..count {
        if pos + 46 > data.len() || data[pos..pos + 4] != [0x50, 0x4b, 0x01, 0x02] {
            return Err(Error::from_reason("ZIP 中央目录记录损坏"));
        }
        let method = u16_le(data, pos + 10).unwrap_or(0);
        let crc32 = u32_le(data, pos + 16).unwrap_or(0);
        let compressed_size = u32_le(data, pos + 20).unwrap_or(0);
        let uncompressed_size = u32_le(data, pos + 24).unwrap_or(0);
        let name_len = u16_le(data, pos + 28).unwrap_or(0) as usize;
        let extra_len = u16_le(data, pos + 30).unwrap_or(0) as usize;
        let comment_len = u16_le(data, pos + 32).unwrap_or(0) as usize;
        let local_header_offset = u32_le(data, pos + 42).unwrap_or(0);
        if compressed_size == u32::MAX || uncompressed_size == u32::MAX || local_header_offset == u32::MAX {
            return Err(Error::from_reason("暂不支持 ZIP64 条目"));
        }
        let name_start = pos + 46;
        let name_end = name_start + name_len;
        if name_end > data.len() {
            return Err(Error::from_reason("ZIP 文件名超出文件范围"));
        }
        entries.push(ZipIndexEntry {
            path: String::from_utf8_lossy(&data[name_start..name_end]).into_owned(),
            method,
            compressed_size,
            uncompressed_size,
            crc32,
            local_header_offset,
        });
        pos = name_end + extra_len + comment_len;
    }
    Ok(entries)
}

#[napi(object)]
pub struct GgbScriptHit {
    pub label: String,
    pub trigger: String,
    pub language: String,
    pub code: String,
}

fn decode_xml_entities(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch != '&' {
            out.push(ch);
            continue;
        }
        let mut entity = String::new();
        for next in chars.by_ref() {
            if next == ';' {
                break;
            }
            entity.push(next);
            if entity.len() > 10 {
                break;
            }
        }
        match entity.as_str() {
            "amp" => out.push('&'),
            "lt" => out.push('<'),
            "gt" => out.push('>'),
            "quot" => out.push('"'),
            "apos" => out.push('\''),
            _ => {
                let code = if let Some(hex) = entity.strip_prefix("#x").or_else(|| entity.strip_prefix("#X")) {
                    u32::from_str_radix(hex, 16).ok()
                } else if let Some(dec) = entity.strip_prefix('#') {
                    dec.parse::<u32>().ok()
                } else {
                    None
                };
                match code.and_then(char::from_u32) {
                    Some(decoded) => out.push(decoded),
                    None => {
                        out.push('&');
                        out.push_str(&entity);
                        out.push(';');
                    }
                }
            }
        }
    }
    out
}

fn attr_in_tag(tag: &str, name: &str) -> Option<String> {
    let pattern = format!("{}=\"", name);
    let start = tag.find(&pattern)? + pattern.len();
    let rest = tag.get(start..)?;
    let end = rest.find('"')?;
    Some(decode_xml_entities(&rest[..end]))
}

/// 快速扫描 geogebra.xml 中的 `<ggbscript>` / `<javascript>` 对象脚本（不构建完整 DOM）。
/// 与 packages/native-bridge/src/fallback.ts 的 ggbScriptScanFallback 语义一致。
#[napi(js_name = "ggbScriptScan")]
pub fn ggb_script_scan(xml: String) -> Vec<GgbScriptHit> {
    let mut hits = Vec::new();
    let bytes = xml.as_bytes();
    let mut pos = 0usize;
    while pos < bytes.len() {
        let Some(rel) = xml[pos..].find("<element") else { break };
        let start = pos + rel;
        let Some(end_rel) = xml[start..].find("</element>") else { break };
        let end = start + end_rel + "</element>".len();
        let block = &xml[start..end];
        let open_end = block.find('>').unwrap_or(block.len());
        let open_tag = &block[..open_end];
        if let Some(label) = attr_in_tag(open_tag, "label") {
            if let Some(ggb_start) = block.find("<ggbscript") {
                let ggb_end = block[ggb_start..].find('>').map(|i| ggb_start + i + 1).unwrap_or(block.len());
                let ggb_tag = &block[ggb_start..ggb_end];
                if let Some(code) = attr_in_tag(ggb_tag, "val").filter(|s| !s.trim().is_empty()) {
                    hits.push(GgbScriptHit {
                        label: label.clone(),
                        trigger: "click".to_string(),
                        language: "geogebra-script".to_string(),
                        code,
                    });
                }
                if let Some(code) = attr_in_tag(ggb_tag, "onUpdate").filter(|s| !s.trim().is_empty()) {
                    hits.push(GgbScriptHit {
                        label: label.clone(),
                        trigger: "update".to_string(),
                        language: "geogebra-script".to_string(),
                        code,
                    });
                }
            }
            if let Some(js_start) = block.find("<javascript") {
                let js_end = block[js_start..].find('>').map(|i| js_start + i + 1).unwrap_or(block.len());
                let js_tag = &block[js_start..js_end];
                if let Some(code) = attr_in_tag(js_tag, "val").filter(|s| !s.trim().is_empty()) {
                    hits.push(GgbScriptHit {
                        label,
                        trigger: "click".to_string(),
                        language: "javascript".to_string(),
                        code,
                    });
                }
            }
        }
        pos = end;
    }
    hits
}
