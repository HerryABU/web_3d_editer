#include <node_api.h>

#include "inflate.h"
#include "ast_patch.h"
#include "codegen.h"

#include <algorithm>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

namespace {

constexpr const char* kAddonVersion = "0.4.0";

bool get_int32(napi_env env, napi_value value, int32_t* out) {
  return napi_get_value_int32(env, value, out) == napi_ok;
}

// 接受 Uint8Array（含 Node Buffer）或 ArrayBuffer，返回只读字节视图（不拷贝）。
bool get_bytes(napi_env env, napi_value value, const uint8_t** data, size_t* length) {
  bool is_typed_array = false;
  if (napi_is_typedarray(env, value, &is_typed_array) == napi_ok && is_typed_array) {
    napi_typedarray_type type;
    size_t len = 0;
    void* ptr = nullptr;
    napi_value array_buffer;
    size_t byte_offset = 0;
    if (napi_get_typedarray_info(env, value, &type, &len, &ptr, &array_buffer, &byte_offset) != napi_ok) {
      return false;
    }
    if (type != napi_uint8_array && type != napi_uint8_clamped_array) return false;
    *data = static_cast<const uint8_t*>(ptr);
    *length = len;
    return true;
  }
  bool is_array_buffer = false;
  if (napi_is_arraybuffer(env, value, &is_array_buffer) == napi_ok && is_array_buffer) {
    void* ptr = nullptr;
    size_t len = 0;
    if (napi_get_arraybuffer_info(env, value, &ptr, &len) != napi_ok) return false;
    *data = static_cast<const uint8_t*>(ptr);
    *length = len;
    return true;
  }
  return false;
}

napi_value throw_error(napi_env env, const char* code, const char* message) {
  napi_throw_error(env, code, message);
  return nullptr;
}

napi_value addon_version(napi_env env, napi_callback_info) {
  napi_value version;
  if (napi_create_string_utf8(env, kAddonVersion, NAPI_AUTO_LENGTH, &version) != napi_ok) return nullptr;
  return version;
}

/**
 * RGBA 位图区域平均重采样，语义与 packages/native-bridge/src/fallback.ts 的 downsampleRgbaFallback 一致：
 * 目标像素 (x, y) 覆盖源矩形 [x*w/tw, (x+1)*w/tw) × [y*h/th, (y+1)*h/th)（整数向下取整，至少 1 像素），
 * 四通道独立求和后四舍五入（(sum + count/2) / count）。
 */
bool get_utf8(napi_env env, napi_value value, std::string& out) {
  size_t length = 0;
  if (napi_get_value_string_utf8(env, value, nullptr, 0, &length) != napi_ok) return false;
  out.resize(length);
  size_t written = 0;
  if (napi_get_value_string_utf8(env, value, out.data(), out.size() + 1, &written) != napi_ok) return false;
  out.resize(written);
  return true;
}

napi_value downsample_rgba(napi_env env, napi_callback_info info) {
  size_t argc = 5;
  napi_value argv[5];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok || argc < 5) {
    return throw_error(env, "ERR_ARGS", "downsampleRgba(width, height, pixels, targetWidth, targetHeight) expects 5 arguments");
  }
  int32_t width = 0, height = 0, target_width = 0, target_height = 0;
  if (!get_int32(env, argv[0], &width) || !get_int32(env, argv[1], &height) ||
      !get_int32(env, argv[3], &target_width) || !get_int32(env, argv[4], &target_height)) {
    return throw_error(env, "ERR_ARGS", "width, height, targetWidth and targetHeight must be 32-bit integers");
  }
  if (width < 1 || height < 1 || target_width < 1 || target_height < 1) {
    return throw_error(env, "ERR_RANGE", "dimensions must be positive integers");
  }
  const uint8_t* pixels = nullptr;
  size_t length = 0;
  if (!get_bytes(env, argv[2], &pixels, &length)) {
    return throw_error(env, "ERR_TYPE", "pixels must be a Uint8Array or ArrayBuffer");
  }
  const size_t required = static_cast<size_t>(width) * static_cast<size_t>(height) * 4;
  if (length < required) {
    return throw_error(env, "ERR_RANGE", "pixels buffer is smaller than width * height * 4");
  }

  const size_t out_size = static_cast<size_t>(target_width) * static_cast<size_t>(target_height) * 4;
  napi_value array_buffer;
  void* out_data = nullptr;
  if (napi_create_arraybuffer(env, out_size, &out_data, &array_buffer) != napi_ok) return nullptr;
  uint8_t* output = static_cast<uint8_t*>(out_data);

  for (int32_t ty = 0; ty < target_height; ++ty) {
    const int32_t y0 = static_cast<int32_t>((static_cast<int64_t>(ty) * height) / target_height);
    int32_t y1 = static_cast<int32_t>((static_cast<int64_t>(ty + 1) * height) / target_height);
    if (y1 <= y0) y1 = y0 + 1;
    if (y1 > height) y1 = height;
    for (int32_t tx = 0; tx < target_width; ++tx) {
      const int32_t x0 = static_cast<int32_t>((static_cast<int64_t>(tx) * width) / target_width);
      int32_t x1 = static_cast<int32_t>((static_cast<int64_t>(tx + 1) * width) / target_width);
      if (x1 <= x0) x1 = x0 + 1;
      if (x1 > width) x1 = width;
      uint64_t r = 0, g = 0, b = 0, a = 0, count = 0;
      for (int32_t sy = y0; sy < y1; ++sy) {
        for (int32_t sx = x0; sx < x1; ++sx) {
          const size_t offset = (static_cast<size_t>(sy) * static_cast<size_t>(width) + static_cast<size_t>(sx)) * 4;
          r += pixels[offset];
          g += pixels[offset + 1];
          b += pixels[offset + 2];
          a += pixels[offset + 3];
          ++count;
        }
      }
      const size_t out_offset = (static_cast<size_t>(ty) * static_cast<size_t>(target_width) + static_cast<size_t>(tx)) * 4;
      output[out_offset] = static_cast<uint8_t>((r + count / 2) / count);
      output[out_offset + 1] = static_cast<uint8_t>((g + count / 2) / count);
      output[out_offset + 2] = static_cast<uint8_t>((b + count / 2) / count);
      output[out_offset + 3] = static_cast<uint8_t>((a + count / 2) / count);
    }
  }

  napi_value result;
  if (napi_create_typedarray(env, napi_uint8_array, out_size, array_buffer, 0, &result) != napi_ok) return nullptr;
  return result;
}

/**
 * RAW DEFLATE 解压（自包含 RFC1951，无 zlib ABI 依赖，Node / Electron 通用）。
 * 接受 Uint8Array / ArrayBuffer，返回解压后的 Uint8Array。
 */
napi_value inflate_raw(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok || argc < 1) {
    return throw_error(env, "ERR_ARGS", "inflateRaw(bytes) expects 1 argument");
  }
  const uint8_t* data = nullptr;
  size_t length = 0;
  if (!get_bytes(env, argv[0], &data, &length)) {
    return throw_error(env, "ERR_TYPE", "bytes must be a Uint8Array or ArrayBuffer");
  }

  std::vector<uint8_t> output;
  try {
    output = web3d::inflate_raw(data, length);
  } catch (const std::exception& error) {
    return throw_error(env, "ERR_ZLIB", error.what());
  }

  napi_value array_buffer;
  void* out_data = nullptr;
  if (napi_create_arraybuffer(env, output.size(), &out_data, &array_buffer) != napi_ok) return nullptr;
  if (!output.empty()) std::memcpy(out_data, output.data(), output.size());
  napi_value result;
  if (napi_create_typedarray(env, napi_uint8_array, output.size(), array_buffer, 0, &result) != napi_ok) return nullptr;
  return result;
}

/** CRC-32（IEEE 多项式，自包含实现），用于校验 .ggb ZIP 条目数据完整性。 */
napi_value zip_crc32(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok || argc < 1) {
    return throw_error(env, "ERR_ARGS", "zipCrc32(bytes) expects 1 argument");
  }
  const uint8_t* data = nullptr;
  size_t length = 0;
  if (!get_bytes(env, argv[0], &data, &length)) {
    return throw_error(env, "ERR_TYPE", "bytes must be a Uint8Array or ArrayBuffer");
  }
  const uint32_t crc = web3d::crc32_ieee(data, length);
  napi_value result;
  if (napi_create_uint32(env, crc, &result) != napi_ok) return nullptr;
  return result;
}

/** 高速源码行索引：返回每行起始的 UTF-16 码元偏移（末尾追加总长度），与 JS 字符串索引一致。 */
napi_value source_line_index(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok || argc < 1) {
    return throw_error(env, "ERR_ARGS", "sourceLineIndex(text) expects 1 argument");
  }
  size_t length = 0;
  if (napi_get_value_string_utf8(env, argv[0], nullptr, 0, &length) != napi_ok) return nullptr;
  std::vector<char> utf8(length + 1);
  size_t written = 0;
  if (napi_get_value_string_utf8(env, argv[0], utf8.data(), utf8.size(), &written) != napi_ok) return nullptr;

  // 与 JS 字符串索引保持一致：按 UTF-16 码元计数（中文 1 个码元，emoji 2 个码元）
  std::vector<uint32_t> offsets;
  uint32_t utf16 = 0;
  offsets.push_back(0);
  for (size_t i = 0; i < written;) {
    uint8_t b = static_cast<uint8_t>(utf8[i]);
    if (b == '\n') {
      ++utf16;
      offsets.push_back(utf16);
      ++i;
      continue;
    }
    if (b < 0x80) { ++utf16; ++i; continue; }
    size_t extra = (b & 0xe0) == 0xc0 ? 1 : (b & 0xf0) == 0xe0 ? 2 : (b & 0xf8) == 0xf0 ? 3 : 0;
    if (extra == 0 || i + extra >= written) { ++utf16; ++i; continue; }
    uint32_t cp = b & (extra == 1 ? 0x1f : extra == 2 ? 0x0f : 0x07);
    for (size_t k = 1; k <= extra; ++k) cp = (cp << 6) | (static_cast<uint8_t>(utf8[i + k]) & 0x3f);
    utf16 += cp > 0xffff ? 2 : 1;
    i += extra + 1;
  }
  offsets.push_back(utf16);

  napi_value array_buffer;
  void* out_data = nullptr;
  const size_t byte_size = offsets.size() * sizeof(uint32_t);
  if (napi_create_arraybuffer(env, byte_size, &out_data, &array_buffer) != napi_ok) return nullptr;
  std::memcpy(out_data, offsets.data(), byte_size);
  napi_value result;
  if (napi_create_typedarray(env, napi_uint32_array, offsets.size(), array_buffer, 0, &result) != napi_ok) return nullptr;
  return result;
}

/** 严格 UTF-8 合法性校验（供源码进入原生编译管线前快速拒绝损坏字节）。 */
napi_value utf8_valid(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok || argc < 1) {
    return throw_error(env, "ERR_ARGS", "utf8Valid(text) expects 1 argument");
  }
  size_t length = 0;
  if (napi_get_value_string_utf8(env, argv[0], nullptr, 0, &length) != napi_ok) return nullptr;
  std::vector<uint8_t> bytes(length + 1);
  size_t written = 0;
  if (napi_get_value_string_utf8(env, argv[0], reinterpret_cast<char*>(bytes.data()), bytes.size(), &written) != napi_ok) return nullptr;

  bool valid = true;
  for (size_t i = 0; i < written;) {
    uint8_t b = bytes[i];
    if (b < 0x80) { ++i; continue; }
    size_t extra = 0;
    uint32_t cp = 0;
    if ((b & 0xe0) == 0xc0) { extra = 1; cp = b & 0x1f; }
    else if ((b & 0xf0) == 0xe0) { extra = 2; cp = b & 0x0f; }
    else if ((b & 0xf8) == 0xf0) { extra = 3; cp = b & 0x07; }
    else { valid = false; break; }
    if (i + extra >= written) { valid = false; break; }
    for (size_t k = 1; k <= extra; ++k) {
      uint8_t next = bytes[i + k];
      if ((next & 0xc0) != 0x80) { valid = false; break; }
      cp = (cp << 6) | (next & 0x3f);
    }
    if (!valid) break;
    if ((extra == 1 && cp < 0x80) || (extra == 2 && cp < 0x800) || (extra == 3 && cp < 0x10000)
        || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) { valid = false; break; }
    i += extra + 1;
  }
  napi_value result;
  if (napi_get_boolean(env, valid, &result) != napi_ok) return nullptr;
  return result;
}

napi_value apply_source_patches(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok || argc < 2) {
    return throw_error(env, "ERR_ARGS", "applySourcePatches(source, patchesJson) expects 2 arguments");
  }
  std::string source;
  std::string patches_json;
  if (!get_utf8(env, argv[0], source) || !get_utf8(env, argv[1], patches_json)) {
    return throw_error(env, "ERR_ARGS", "applySourcePatches expects string arguments");
  }
  std::string error;
  std::string patched = web3d_ast::applySourcePatches(source, patches_json, error);
  if (!error.empty()) return throw_error(env, "ERR_PATCH", error.c_str());
  napi_value result;
  if (napi_create_string_utf8(env, patched.data(), patched.size(), &result) != napi_ok) return nullptr;
  return result;
}

napi_value html_tag_scan(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok || argc < 1) {
    return throw_error(env, "ERR_ARGS", "htmlTagScan(source) expects 1 argument");
  }
  std::string source;
  if (!get_utf8(env, argv[0], source)) return throw_error(env, "ERR_ARGS", "htmlTagScan expects a string");
  std::string json = web3d_ast::htmlTagScan(source);
  napi_value result;
  if (napi_create_string_utf8(env, json.data(), json.size(), &result) != napi_ok) return nullptr;
  return result;
}

/** C++ HTML AST 代码生成：emitHtmlAst(nodesJson, optionsJson) → JSON {code, mappings, ...} */
napi_value emit_html_ast(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok || argc < 2) {
    return throw_error(env, "ERR_ARGS", "emitHtmlAst(nodesJson, optionsJson) expects 2 arguments");
  }
  std::string nodes_json, options_json;
  if (!get_utf8(env, argv[0], nodes_json) || !get_utf8(env, argv[1], options_json)) {
    return throw_error(env, "ERR_ARGS", "emitHtmlAst expects string arguments");
  }
  std::string error;
  std::string result_json = web3d_codegen::emitHtmlAstJson(nodes_json, options_json, error);
  if (!error.empty()) return throw_error(env, "ERR_CODEGEN", error.c_str());
  napi_value result;
  if (napi_create_string_utf8(env, result_json.data(), result_json.size(), &result) != napi_ok) return nullptr;
  return result;
}

/** C++ Token 流代码重生成：emitTokens(source, tokensUint32Array, mode) → code 字符串 */
napi_value emit_tokens(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value argv[3];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok || argc < 3) {
    return throw_error(env, "ERR_ARGS", "emitTokens(source, tokens, mode) expects 3 arguments");
  }
  std::string source;
  if (!get_utf8(env, argv[0], source)) return throw_error(env, "ERR_ARGS", "source must be string");
  int32_t mode = 0;
  if (!get_int32(env, argv[2], &mode)) return throw_error(env, "ERR_ARGS", "mode must be int32");

  bool is_typed = false;
  napi_typedarray_type type;
  size_t length = 0;
  void* data = nullptr;
  napi_value ab;
  size_t byte_offset = 0;
  if (napi_is_typedarray(env, argv[1], &is_typed) != napi_ok || !is_typed
      || napi_get_typedarray_info(env, argv[1], &type, &length, &data, &ab, &byte_offset) != napi_ok
      || type != napi_uint32_array) {
    return throw_error(env, "ERR_TYPE", "tokens must be a Uint32Array");
  }
  std::string error;
  std::string code = web3d_codegen::emitTokensString(
      source, static_cast<const uint32_t*>(data), length, mode, error);
  if (!error.empty()) return throw_error(env, "ERR_CODEGEN", error.c_str());
  napi_value result;
  if (napi_create_string_utf8(env, code.data(), code.size(), &result) != napi_ok) return nullptr;
  return result;
}

napi_value init(napi_env env, napi_value exports) {
  napi_property_descriptor descriptors[] = {
    {"addonVersion", nullptr, addon_version, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"downsampleRgba", nullptr, downsample_rgba, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"inflateRaw", nullptr, inflate_raw, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"zipCrc32", nullptr, zip_crc32, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"sourceLineIndex", nullptr, source_line_index, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"utf8Valid", nullptr, utf8_valid, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"applySourcePatches", nullptr, apply_source_patches, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"htmlTagScan", nullptr, html_tag_scan, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"emitHtmlAst", nullptr, emit_html_ast, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"emitTokens", nullptr, emit_tokens, nullptr, nullptr, nullptr, napi_default, nullptr},
  };
  const size_t count = sizeof(descriptors) / sizeof(descriptors[0]);
  if (napi_define_properties(env, exports, count, descriptors) != napi_ok) return nullptr;
  return exports;
}

}  // namespace

NAPI_MODULE_INIT() {
  return init(env, exports);
}
