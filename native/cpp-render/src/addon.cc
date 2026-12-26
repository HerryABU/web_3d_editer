#include <node_api.h>

#include <zlib.h>

#include <algorithm>
#include <cstdint>
#include <cstring>
#include <vector>

namespace {

constexpr const char* kAddonVersion = "0.2.0";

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
 * RAW DEFLATE 解压（zlib inflateInit2(-MAX_WBITS)），供 .ggb ZIP 条目原生加速解包。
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

  z_stream strm{};
  if (inflateInit2(&strm, -MAX_WBITS) != Z_OK) {
    return throw_error(env, "ERR_ZLIB", "inflateInit2 failed");
  }
  strm.next_in = const_cast<Bytef*>(data);
  strm.avail_in = static_cast<uInt>(length);

  size_t capacity = std::max<size_t>(4096, length * 2 + 64);
  std::vector<uint8_t> buffer(capacity);
  int status = Z_OK;
  while (true) {
    const size_t produced = static_cast<size_t>(strm.total_out);
    if (produced >= buffer.size()) {
      buffer.resize(buffer.size() * 2);
    }
    strm.next_out = static_cast<Bytef*>(buffer.data() + produced);
    strm.avail_out = static_cast<uInt>(buffer.size() - produced);
    status = inflate(&strm, Z_NO_FLUSH);
    if (status == Z_STREAM_END) break;
    if (status != Z_OK) {
      inflateEnd(&strm);
      return throw_error(env, "ERR_ZLIB", "raw deflate stream is invalid or truncated");
    }
    if (strm.avail_in == 0 && strm.avail_out != 0) {
      inflateEnd(&strm);
      return throw_error(env, "ERR_ZLIB", "raw deflate stream ended unexpectedly");
    }
  }
  const size_t total = static_cast<size_t>(strm.total_out);
  inflateEnd(&strm);

  napi_value array_buffer;
  void* out_data = nullptr;
  if (napi_create_arraybuffer(env, total, &out_data, &array_buffer) != napi_ok) return nullptr;
  if (total > 0) std::memcpy(out_data, buffer.data(), total);
  napi_value result;
  if (napi_create_typedarray(env, napi_uint8_array, total, array_buffer, 0, &result) != napi_ok) return nullptr;
  return result;
}

/** CRC-32（zlib crc32），用于校验 .ggb ZIP 条目数据完整性。 */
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
  uLong crc = crc32(0L, Z_NULL, 0);
  if (length > 0) crc = crc32(crc, data, static_cast<uInt>(length));
  napi_value result;
  if (napi_create_uint32(env, static_cast<uint32_t>(crc), &result) != napi_ok) return nullptr;
  return result;
}

napi_value init(napi_env env, napi_value exports) {
  napi_property_descriptor descriptors[] = {
    {"addonVersion", nullptr, addon_version, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"downsampleRgba", nullptr, downsample_rgba, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"inflateRaw", nullptr, inflate_raw, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"zipCrc32", nullptr, zip_crc32, nullptr, nullptr, nullptr, napi_default, nullptr},
  };
  const size_t count = sizeof(descriptors) / sizeof(descriptors[0]);
  if (napi_define_properties(env, exports, count, descriptors) != napi_ok) return nullptr;
  return exports;
}

}  // namespace

NAPI_MODULE_INIT() {
  return init(env, exports);
}
