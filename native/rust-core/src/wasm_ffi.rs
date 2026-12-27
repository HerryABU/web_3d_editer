//! WASM 目标专用的纯 C ABI 导出（不依赖 napi / wasm-bindgen，单线程线性内存协议）。
//!
//! 调用约定（与 packages/editor-shell/src/app/wasm-kernel.ts 严格对应）：
//! 1. JS 通过 `rust_alloc(size)` 分配输入缓冲区，将请求字节写入 `exports.memory`；
//! 2. 调用 `rust_code_tokenize(ptr, len)` 或 `rust_html_ast_index(ptr, len)`，返回输出字节长度；
//! 3. 输出位于 `rust_out_ptr()` 开始的连续字节中，JS 拷贝（slice）后即可发起下一次调用；
//! 4. 输入字节缓冲区由 JS 调 `rust_dealloc(ptr, size)` 释放（Rust 侧输出缓冲自动复用）。
//!
//! `rust_code_tokenize` 输入帧（全部 u32 小端）：
//!   [langByteLen: u32][lang utf8][maxTokens: u32][sourceByteLen: u32][source utf8]
//! `rust_code_tokenize` 输出帧：
//!   [0..4]   magic = 0x54535552 ("RUST")
//!   [4..8]   tokenCount (u32)
//!   [8..12]  lineCount (u32)
//!   [12..16] truncated (0/1, u32)
//!   [16..24] elapsedMs (f64 LE)
//!   [32+i*8 .. 40+i*8]  第 i 个 u32 数组的 (byteOffset: u32, elementCount: u32)，i = 0..7：
//!            tokens / lineStarts / brackets / unmatched / tagPairs / folds / kindCounts
//!   [128..]  7 个 u32 数组原始小端字节（byteOffset 均按 4 字节对齐）

use std::alloc::{alloc, dealloc, Layout};
use std::cell::RefCell;

use crate::code_lexer;

thread_local! {
    static OUT_BUF: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

const HEADER_BYTES: usize = 128;

fn write_u32_le(buf: &mut [u8], offset: usize, value: u32) {
    buf[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
}

fn read_u32_le(bytes: &[u8], offset: usize) -> Option<u32> {
    let slice = bytes.get(offset..offset + 4)?;
    Some(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn push_u32_vec_bytes(out: &mut Vec<u8>, values: &[u32]) {
    let start = out.len();
    out.resize(start + values.len() * 4, 0);
    for (i, v) in values.iter().enumerate() {
        out[start + i * 4..start + i * 4 + 4].copy_from_slice(&v.to_le_bytes());
    }
}

#[no_mangle]
pub extern "C" fn rust_wasm_abi() -> u32 {
    1
}

#[no_mangle]
pub extern "C" fn rust_alloc(size: usize) -> *mut u8 {
    let layout = match Layout::from_size_align(size.max(1), 8) {
        Ok(l) => l,
        Err(_) => return std::ptr::null_mut(),
    };
    unsafe { alloc(layout) }
}

#[no_mangle]
pub unsafe extern "C" fn rust_dealloc(ptr: *mut u8, size: usize) {
    if ptr.is_null() {
        return;
    }
    if let Ok(layout) = Layout::from_size_align(size.max(1), 8) {
        dealloc(ptr, layout);
    }
}

#[no_mangle]
pub extern "C" fn rust_out_ptr() -> *const u8 {
    OUT_BUF.with(|buf| buf.borrow().as_ptr())
}

#[no_mangle]
pub extern "C" fn rust_code_tokenize(in_ptr: *const u8, in_len: usize) -> usize {
    if in_ptr.is_null() || in_len < 12 {
        return 0;
    }
    let input = unsafe { std::slice::from_raw_parts(in_ptr, in_len) };
    let Some(lang_len) = read_u32_le(input, 0).map(|v| v as usize) else { return 0 };
    if 4 + lang_len + 8 > in_len {
        return 0;
    }
    let lang = String::from_utf8_lossy(&input[4..4 + lang_len]).into_owned();
    let Some(max_tokens) = read_u32_le(input, 4 + lang_len) else { return 0 };
    let Some(src_len) = read_u32_le(input, 8 + lang_len).map(|v| v as usize) else { return 0 };
    let src_start = 12 + lang_len;
    if src_start + src_len > in_len {
        return 0;
    }
    let source = String::from_utf8_lossy(&input[src_start..src_start + src_len]).into_owned();

    let result = code_lexer::tokenize(&source, &lang, max_tokens);
    let arrays: [&[u32]; 7] = [
        &result.tokens.0,
        &result.line_starts.0,
        &result.brackets.0,
        &result.unmatched.0,
        &result.tag_pairs.0,
        &result.folds.0,
        &result.kind_counts.0,
    ];

    OUT_BUF.with(|cell| {
        let mut out = cell.borrow_mut();
        out.clear();
        out.resize(HEADER_BYTES, 0);
        write_u32_le(&mut out, 0, 0x5453_5552); // "RUST"
        write_u32_le(&mut out, 4, result.token_count);
        write_u32_le(&mut out, 8, result.line_count);
        write_u32_le(&mut out, 12, if result.truncated { 1 } else { 0 });
        out[16..24].copy_from_slice(&result.elapsed_ms.to_le_bytes());

        let mut cursor = HEADER_BYTES;
        for (i, arr) in arrays.iter().enumerate() {
            let byte_len = arr.len() * 4;
            write_u32_le(&mut out, 32 + i * 8, cursor as u32);
            write_u32_le(&mut out, 36 + i * 8, arr.len() as u32);
            push_u32_vec_bytes(&mut out, arr);
            cursor += byte_len;
        }
        out.len()
    })
}

#[no_mangle]
pub extern "C" fn rust_html_ast_index(in_ptr: *const u8, in_len: usize) -> usize {
    if in_ptr.is_null() {
        return 0;
    }
    let bytes = unsafe { std::slice::from_raw_parts(in_ptr, in_len) };
    let source = String::from_utf8_lossy(bytes).into_owned();
    let json = crate::html_ast::index(&source);
    OUT_BUF.with(|cell| {
        let mut out = cell.borrow_mut();
        out.clear();
        out.extend_from_slice(json.as_bytes());
        out.len()
    })
}
