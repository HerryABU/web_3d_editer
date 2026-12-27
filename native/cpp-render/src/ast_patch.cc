#include "ast_patch.h"

#include <algorithm>
#include <cstdint>
#include <cstdlib>
#include <vector>

namespace web3d_ast {
namespace {

struct Patch {
  size_t start_u16;
  size_t end_u16;
  std::string text;
};

void skip_ws(const std::string& s, size_t& p) {
  while (p < s.size() && (s[p] == ' ' || s[p] == '\t' || s[p] == '\r' || s[p] == '\n')) ++p;
}

bool parse_string(const std::string& s, size_t& p, std::string& out) {
  if (p >= s.size() || s[p] != '"') return false;
  ++p;
  out.clear();
  while (p < s.size()) {
    unsigned char c = static_cast<unsigned char>(s[p++]);
    if (c == '"') return true;
    if (c != '\\') { out.push_back(static_cast<char>(c)); continue; }
    if (p >= s.size()) return false;
    char esc = s[p++];
    switch (esc) {
      case '"': out.push_back('"'); break;
      case '\\': out.push_back('\\'); break;
      case '/': out.push_back('/'); break;
      case 'b': out.push_back('\b'); break;
      case 'f': out.push_back('\f'); break;
      case 'n': out.push_back('\n'); break;
      case 'r': out.push_back('\r'); break;
      case 't': out.push_back('\t'); break;
      case 'u': {
        if (p + 4 > s.size()) return false;
        unsigned int cp = 0;
        for (int k = 0; k < 4; ++k) {
          char h = s[p++];
          cp <<= 4;
          if (h >= '0' && h <= '9') cp |= static_cast<unsigned int>(h - '0');
          else if (h >= 'a' && h <= 'f') cp |= static_cast<unsigned int>(h - 'a' + 10);
          else if (h >= 'A' && h <= 'F') cp |= static_cast<unsigned int>(h - 'A' + 10);
          else return false;
        }
        // UTF-8 编码 BMP 码点（代理对在 JS JSON 中通常成对出现，逐单元编码即可保持往返一致）
        if (cp < 0x80) out.push_back(static_cast<char>(cp));
        else if (cp < 0x800) {
          out.push_back(static_cast<char>(0xc0 | (cp >> 6)));
          out.push_back(static_cast<char>(0x80 | (cp & 0x3f)));
        } else {
          out.push_back(static_cast<char>(0xe0 | (cp >> 12)));
          out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3f)));
          out.push_back(static_cast<char>(0x80 | (cp & 0x3f)));
        }
        break;
      }
      default: return false;
    }
  }
  return false;
}

bool parse_uint(const std::string& s, size_t& p, size_t& out) {
  if (p >= s.size() || s[p] < '0' || s[p] > '9') return false;
  size_t value = 0;
  while (p < s.size() && s[p] >= '0' && s[p] <= '9') {
    value = value * 10 + static_cast<size_t>(s[p] - '0');
    ++p;
  }
  out = value;
  return true;
}

bool parse_patches(const std::string& json, std::vector<Patch>& patches) {
  size_t p = 0;
  skip_ws(json, p);
  if (p >= json.size() || json[p] != '[') return false;
  ++p;
  skip_ws(json, p);
  if (p < json.size() && json[p] == ']') return true;
  while (p < json.size()) {
    skip_ws(json, p);
    if (p >= json.size() || json[p] != '{') return false;
    ++p;
    Patch patch{0, 0, ""};
    bool has_start = false;
    bool has_end = false;
    bool has_text = false;
    skip_ws(json, p);
    if (p < json.size() && json[p] == '}') { ++p; }
    else {
      while (true) {
        skip_ws(json, p);
        std::string key;
        if (!parse_string(json, p, key)) return false;
        skip_ws(json, p);
        if (p >= json.size() || json[p] != ':') return false;
        ++p;
        skip_ws(json, p);
        if (key == "start") { if (!parse_uint(json, p, patch.start_u16)) return false; has_start = true; }
        else if (key == "end") { if (!parse_uint(json, p, patch.end_u16)) return false; has_end = true; }
        else if (key == "text") { if (!parse_string(json, p, patch.text)) return false; has_text = true; }
        else return false;
        skip_ws(json, p);
        if (p < json.size() && json[p] == ',') { ++p; continue; }
        if (p < json.size() && json[p] == '}') { ++p; break; }
        return false;
      }
    }
    if (!has_start || !has_end || !has_text || patch.end_u16 < patch.start_u16) return false;
    patches.push_back(std::move(patch));
    skip_ws(json, p);
    if (p < json.size() && json[p] == ',') { ++p; continue; }
    if (p < json.size() && json[p] == ']') { ++p; return true; }
    return false;
  }
  return false;
}

// 把 UTF-16 偏移映射到 UTF-8 字节偏移；越界返回 false。
bool u16_to_byte(const std::string& src, size_t u16_offset, size_t& byte_offset) {
  size_t u16 = 0;
  size_t byte = 0;
  while (byte < src.size() && u16 < u16_offset) {
    unsigned char c = static_cast<unsigned char>(src[byte]);
    u16 += (c >= 0xf0) ? 2 : ((c & 0xc0) != 0x80 ? 1 : 0);
    ++byte;
  }
  // 若停在 4 字节 UTF-8（UTF-16 代理对）的中间，前进到下一个完整字符边界
  while (byte < src.size() && (static_cast<unsigned char>(src[byte]) & 0xc0) == 0x80) ++byte;
  if (u16 < u16_offset) return false;
  byte_offset = byte;
  return true;
}

size_t u16_length(const std::string& src) {
  size_t u16 = 0;
  for (unsigned char c : src) u16 += (c >= 0xf0) ? 2 : ((c & 0xc0) != 0x80 ? 1 : 0);
  return u16;
}

}  // namespace

std::string applySourcePatches(const std::string& source, const std::string& patches_json, std::string& error) {
  error.clear();
  std::vector<Patch> patches;
  if (!parse_patches(patches_json, patches)) {
    error = "invalid-patch-json";
    return source;
  }
  const size_t total_u16 = u16_length(source);
  std::vector<Patch> resolved;
  resolved.reserve(patches.size());
  for (const auto& p : patches) {
    size_t sb = 0;
    size_t eb = 0;
    if (!u16_to_byte(source, p.start_u16, sb) || !u16_to_byte(source, p.end_u16, eb)) {
      error = "patch-offset-out-of-range";
      return source;
    }
    resolved.push_back({sb, eb, p.text});
  }
  std::sort(resolved.begin(), resolved.end(), [](const Patch& a, const Patch& b) {
    return a.start_u16 < b.start_u16 || (a.start_u16 == b.start_u16 && a.end_u16 < b.end_u16);
  });
  for (size_t i = 1; i < resolved.size(); ++i) {
    if (resolved[i].start_u16 < resolved[i - 1].end_u16) {
      error = "overlapping-patches";
      return source;
    }
  }
  std::string out = source;
  for (size_t i = resolved.size(); i > 0; --i) {
    const auto& p = resolved[i - 1];
    out.replace(p.start_u16, p.end_u16 - p.start_u16, p.text);
  }
  return out;
}

std::string htmlTagScan(const std::string& source) {
  size_t tags = 0;
  size_t attrs = 0;
  size_t max_depth = 0;
  size_t depth = 0;
  const size_t len = source.size();
  size_t i = 0;
  while (i < len) {
    size_t lt = source.find('<', i);
    if (lt == std::string::npos) break;
    i = lt;
    if (source.compare(i, 4, "<!--") == 0) {
      size_t end = source.find("-->", i + 4);
      i = end == std::string::npos ? len : end + 3;
      continue;
    }
    size_t j = i + 1;
    bool closing = j < len && source[j] == '/';
    if (closing) ++j;
    size_t name_start = j;
    while (j < len && ((source[j] >= 'a' && source[j] <= 'z') || (source[j] >= 'A' && source[j] <= 'Z')
                       || (source[j] >= '0' && source[j] <= '9') || source[j] == ':' || source[j] == '_' || source[j] == '-')) {
      ++j;
    }
    if (j == name_start) { ++i; continue; }
    std::string name = source.substr(name_start, j - name_start);
    for (char& c : name) if (c >= 'A' && c <= 'Z') c = static_cast<char>(c - 'A' + 'a');
    char quote = 0;
    size_t k = j;
    while (k < len) {
      char c = source[k];
      if (quote) { if (c == quote) quote = 0; }
      else if (c == '"' || c == '\'') quote = c;
      else if (c == '>') break;
      ++k;
    }
    std::string raw = source.substr(j, k < len ? k - j : len - j);
    size_t tag_attrs = 0;
    {
      char aq = 0;
      for (char c : raw) {
        if (aq) { if (c == aq) aq = 0; }
        else if (c == '"' || c == '\'') aq = c;
        else if (c == '=') ++tag_attrs;
      }
    }
    attrs += tag_attrs;
    if (!closing) ++tags;
    bool is_void = name == "br" || name == "hr" || name == "img" || name == "input" || name == "meta"
                   || name == "link" || name == "source" || name == "area" || name == "base"
                   || name == "col" || name == "embed" || name == "param" || name == "track" || name == "wbr";
    if (closing) { if (depth > 0) --depth; }
    else if (!is_void && !(raw.size() >= 1 && raw.back() == '/')) {
      if (depth > max_depth) max_depth = depth;
      ++depth;
    }
    i = k < len ? k + 1 : len;
  }
  return "{\"tags\":" + std::to_string(tags) + ",\"attrs\":" + std::to_string(attrs)
         + ",\"maxDepth\":" + std::to_string(max_depth) + ",\"bytes\":" + std::to_string(len) + "}";
}

}  // namespace web3d_ast
