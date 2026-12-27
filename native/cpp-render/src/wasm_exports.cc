// C++ 内核 WASM 目标导出（Emscripten，不依赖 napi）。
// 与 packages/editor-shell/src/app/wasm-kernel.ts 的二进制 C ABI 协议严格对应。
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

#include "codegen.h"
#include "ast_patch.h"

namespace {
thread_local std::string g_out;

bool read_u32(const uint8_t* data, size_t size, size_t offset, uint32_t& value) {
  if (offset + 4 > size) return false;
  uint32_t v = 0;
  std::memcpy(&v, data + offset, 4);
  value = v;  // wasm32 为小端架构，memcpy 后即为原生 u32
  return true;
}

std::string json_escape(const std::string& s) {
  std::string out = "\"";
  for (char c : s) {
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (static_cast<unsigned char>(c) < 0x20) {
          char hex[8];
          std::snprintf(hex, sizeof(hex), "\\u%04x", static_cast<unsigned char>(c));
          out += hex;
        } else {
          out += c;
        }
    }
  }
  out += "\"";
  return out;
}
}  // namespace

extern "C" {

int cpp_wasm_abi() {
  return 1;
}

void* cpp_alloc(size_t size) {
  return std::malloc(size ? size : 1);
}

void cpp_free(void* ptr, size_t) {
  std::free(ptr);
}

const uint8_t* cpp_out_ptr() {
  return reinterpret_cast<const uint8_t*>(g_out.data());
}

// 输入: [u32 dtoJsonByteLen][dtoJson utf8][u32 optionsJsonByteLen][optionsJson utf8]
// 输出: 与 napi emitHtmlAst 完全一致的 JSON 字符串（出错时为 {"error":"..."}）。
size_t cpp_emit_html_ast(const uint8_t* in, size_t in_len) {
  uint32_t dto_len = 0, opt_len = 0;
  if (!in || !read_u32(in, in_len, 0, dto_len) || 4ULL + dto_len + 4 > in_len
      || !read_u32(in, in_len, 4 + dto_len, opt_len)
      || 8ULL + dto_len + opt_len > in_len) {
    g_out = "{\"error\":\"invalid cpp_emit_html_ast input frame\"}";
    return g_out.size();
  }
  std::string dto(reinterpret_cast<const char*>(in + 4), dto_len);
  std::string opts(reinterpret_cast<const char*>(in + 8 + dto_len), opt_len);
  std::string error;
  std::string result = web3d_codegen::emitHtmlAstJson(dto, opts, error);
  if (!error.empty()) {
    g_out = "{\"error\":";
    g_out += json_escape(error);
    g_out += "}";
  } else {
    g_out = std::move(result);
  }
  return g_out.size();
}

// 输入: [u32 mode][u32 sourceByteLen][source utf8][tokens u32 小端字节序列]
// 输出: [status byte: 0=成功/1=错误][payload utf8 字节（生成代码或错误说明）]
size_t cpp_emit_tokens(const uint8_t* in, size_t in_len) {
  uint32_t mode = 0, src_len = 0;
  if (!in || !read_u32(in, in_len, 0, mode) || !read_u32(in, in_len, 4, src_len)
      || 8ULL + src_len > in_len) {
    g_out.assign("\x01", 1);
    g_out += "invalid cpp_emit_tokens input frame";
    return g_out.size();
  }
  const size_t tokens_offset = 8 + src_len;
  const size_t tokens_bytes = in_len - tokens_offset;
  std::vector<uint32_t> tokens(tokens_bytes / 4, 0);
  if (!tokens.empty()) {
    std::memcpy(tokens.data(), in + tokens_offset, tokens.size() * 4);
  }
  std::string source(reinterpret_cast<const char*>(in + 8), src_len);
  std::string error;
  std::string code = web3d_codegen::emitTokensString(
      source, tokens.data(), tokens.size(), static_cast<int>(mode), error);
  g_out.clear();
  if (!error.empty()) {
    g_out.push_back('\x01');
    g_out.append(error);
  } else {
    g_out.push_back('\0');
    g_out.append(code);
  }
  return g_out.size();
}

// 输入: [u32 sourceByteLen][source utf8][patchesJson utf8]（复用 HTML 源码补丁内核）
size_t cpp_apply_patches(const uint8_t* in, size_t in_len) {
  uint32_t src_len = 0;
  if (!in || !read_u32(in, in_len, 0, src_len) || 4ULL + src_len > in_len) {
    g_out.assign("\x01", 1);
    g_out += "invalid cpp_apply_patches input frame";
    return g_out.size();
  }
  std::string source(reinterpret_cast<const char*>(in + 4), src_len);
  std::string patches(reinterpret_cast<const char*>(in + 4 + src_len), in_len - 4 - src_len);
  std::string error;
  std::string result = web3d_ast::applySourcePatches(source, patches, error);
  g_out.clear();
  if (!error.empty()) {
    g_out.push_back('\x01');
    g_out.append(error);
  } else {
    g_out.push_back('\0');
    g_out.append(result);
  }
  return g_out.size();
}

// 输入: 原始源码 UTF-8 字节；输出: htmlTagScan 的 JSON UTF-8 字节。
size_t cpp_html_tag_scan(const uint8_t* in, size_t in_len) {
  std::string source;
  if (in && in_len > 0) source.assign(reinterpret_cast<const char*>(in), in_len);
  g_out = web3d_ast::htmlTagScan(source);
  return g_out.size();
}

}  // extern "C"
