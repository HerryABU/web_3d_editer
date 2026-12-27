#include "codegen.h"

#include <algorithm>
#include <cctype>
#include <cstdint>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

namespace web3d_codegen {
namespace {

// ---------- 轻量 JSON 解析（仅解析发射器 DTO，未知字段通过 skip_value 安全跳过） ----------

struct JsonToken {
  std::string str;
  double num = 0;
  bool flag = false;
};

bool is_ws(char c) { return c == ' ' || c == '\t' || c == '\r' || c == '\n'; }

void skip_ws(const std::string& s, size_t& p) {
  while (p < s.size() && is_ws(s[p])) ++p;
}

bool parse_string(const std::string& s, size_t& p, std::string& out) {
  if (p >= s.size() || s[p] != '"') return false;
  ++p;
  out.clear();
  while (p < s.size()) {
    unsigned char c = static_cast<unsigned char>(s[p++]);
    if (c == '"') return true;
    if (c != '\\') {
      out.push_back(static_cast<char>(c));
      continue;
    }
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
        if (cp < 0x80) {
          out.push_back(static_cast<char>(cp));
        } else if (cp < 0x800) {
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

bool skip_value(const std::string& s, size_t& p) {
  skip_ws(s, p);
  if (p >= s.size()) return false;
  char c = s[p];
  if (c == '"') {
    std::string tmp;
    return parse_string(s, p, tmp);
  }
  if (c == '{' || c == '[') {
    // 迭代栈跳过嵌套容器（不递归）
    char open = c;
    char close = (c == '{') ? '}' : ']';
    std::vector<char> stack;
    stack.push_back(close);
    ++p;
    while (p < s.size() && !stack.empty()) {
      char cur = s[p];
      if (cur == '"') {
        std::string tmp;
        if (!parse_string(s, p, tmp)) return false;
        continue;
      }
      if (cur == '{' || cur == '[') {
        stack.push_back(cur == '{' ? '}' : ']');
        ++p;
        continue;
      }
      if (cur == '}' || cur == ']') {
        if (stack.back() != cur) return false;
        stack.pop_back();
        ++p;
        continue;
      }
      (void)open;
      ++p;
    }
    skip_ws(s, p);
    return stack.empty();
  }
  if (s.compare(p, 4, "null") == 0) { p += 4; return true; }
  if (s.compare(p, 4, "true") == 0) { p += 4; return true; }
  if (s.compare(p, 5, "false") == 0) { p += 5; return true; }
  if (c == '-' || (c >= '0' && c <= '9')) {
    ++p;
    while (p < s.size() && ((s[p] >= '0' && s[p] <= '9') || s[p] == '.' || s[p] == 'e' || s[p] == 'E' || s[p] == '+' || s[p] == '-')) ++p;
    return true;
  }
  return false;
}

void json_escape_append(const std::string& in, std::string& out) {
  out.push_back('"');
  for (char ch : in) {
    switch (ch) {
      case '"': out.append("\\\""); break;
      case '\\': out.append("\\\\"); break;
      case '\n': out.append("\\n"); break;
      case '\r': out.append("\\r"); break;
      case '\t': out.append("\\t"); break;
      default:
        if (static_cast<unsigned char>(ch) < 0x20) {
          const char hex[] = "0123456789abcdef";
          unsigned char uc = static_cast<unsigned char>(ch);
          out.append("\\u00");
          out.push_back(hex[uc >> 4]);
          out.push_back(hex[uc & 15]);
        } else {
          out.push_back(ch);
        }
    }
  }
  out.push_back('"');
}

// ---------- UTF-16 与转义工具 ----------

size_t u16_len(const std::string& s) {
  size_t n = 0;
  for (unsigned char c : s) {
    if ((c & 0xc0) == 0x80) continue;
    n += (c >= 0xf0) ? 2 : 1;
  }
  return n;
}

void append_u16_len(const std::string& s, size_t& u16) {
  for (unsigned char c : s) {
    if ((c & 0xc0) == 0x80) continue;
    u16 += (c >= 0xf0) ? 2 : 1;
  }
}

std::string escape_text(const std::string& in) {
  std::string out;
  out.reserve(in.size() + 16);
  for (char c : in) {
    if (c == '&') out.append("&amp;");
    else if (c == '<') out.append("&lt;");
    else if (c == '>') out.append("&gt;");
    else out.push_back(c);
  }
  return out;
}

std::string escape_attr(const std::string& in) {
  std::string out;
  out.reserve(in.size() + 16);
  for (char c : in) {
    if (c == '&') out.append("&amp;");
    else if (c == '"') out.append("&quot;");
    else if (c == '<') out.append("&lt;");
    else out.push_back(c);
  }
  return out;
}

std::string escape_comment(const std::string& in) {
  std::string out;
  out.reserve(in.size() + 8);
  for (size_t i = 0; i < in.size(); ++i) {
    if (in[i] == '-' && i + 1 < in.size() && in[i + 1] == '-') {
      out.append("-&#45;");
      ++i;
    } else {
      out.push_back(in[i]);
    }
  }
  return out;
}

std::string collapse_ws(const std::string& in) {
  std::string out;
  out.reserve(in.size());
  bool in_ws = false;
  for (unsigned char c : in) {
    if (c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == '\f') {
      if (!in_ws) out.push_back(' ');
      in_ws = true;
    } else {
      out.push_back(static_cast<char>(c));
      in_ws = false;
    }
  }
  return out;
}

const std::unordered_set<std::string>& void_tags() {
  static const std::unordered_set<std::string> tags = {
      "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
      "param", "source", "track", "wbr"};
  return tags;
}

const std::unordered_set<std::string>& raw_text_tags() {
  static const std::unordered_set<std::string> tags = {
      "script", "style", "textarea", "title", "xmp", "iframe", "noembed", "noframes", "plaintext"};
  return tags;
}

// ---------- DTO 节点解析 ----------

struct EmitNode {
  std::string id;
  std::string parent_id;
  std::string kind;
  std::string name;
  std::string text;
  std::string raw;
  std::vector<std::pair<std::string, std::string>> attrs;
  uint32_t flags = 0;  // 1=void, 2=selfClosing
  std::vector<int> children;
};

bool parse_attrs(const std::string& s, size_t& p, std::vector<std::pair<std::string, std::string>>& out) {
  skip_ws(s, p);
  if (p >= s.size() || s[p] != '[') return false;
  ++p;
  skip_ws(s, p);
  if (p < s.size() && s[p] == ']') { ++p; return true; }
  while (p < s.size()) {
    skip_ws(s, p);
    // 支持 ["name","value"] 或 {"name":..,"value":..}
    if (p < s.size() && s[p] == '[') {
      ++p;
      skip_ws(s, p);
      std::string k, v;
      if (!parse_string(s, p, k)) return false;
      skip_ws(s, p);
      if (p >= s.size() || s[p] != ',') return false;
      ++p;
      skip_ws(s, p);
      if (!parse_string(s, p, v)) return false;
      skip_ws(s, p);
      if (p >= s.size() || s[p] != ']') return false;
      ++p;
      out.emplace_back(std::move(k), std::move(v));
    } else if (p < s.size() && s[p] == '{') {
      ++p;
      std::string k, v;
      bool has_k = false, has_v = false;
      skip_ws(s, p);
      if (p < s.size() && s[p] == '}') { ++p; }
      else {
        while (true) {
          skip_ws(s, p);
          std::string key;
          if (!parse_string(s, p, key)) return false;
          skip_ws(s, p);
          if (p >= s.size() || s[p] != ':') return false;
          ++p;
          skip_ws(s, p);
          if (key == "name") { if (!parse_string(s, p, k)) return false; has_k = true; }
          else if (key == "value") { if (!parse_string(s, p, v)) return false; has_v = true; }
          else if (!skip_value(s, p)) return false;
          skip_ws(s, p);
          if (p < s.size() && s[p] == ',') { ++p; continue; }
          if (p < s.size() && s[p] == '}') { ++p; break; }
          return false;
        }
      }
      if (!has_k) return false;
      out.emplace_back(std::move(k), std::move(v));
    } else {
      return false;
    }
    skip_ws(s, p);
    if (p < s.size() && s[p] == ',') { ++p; continue; }
    if (p < s.size() && s[p] == ']') { ++p; return true; }
    return false;
  }
  return false;
}

bool parse_nodes(const std::string& s, std::vector<EmitNode>& nodes) {
  size_t p = 0;
  skip_ws(s, p);
  if (p >= s.size() || s[p] != '[') return false;
  ++p;
  skip_ws(s, p);
  if (p < s.size() && s[p] == ']') return true;
  while (p < s.size()) {
    skip_ws(s, p);
    if (p >= s.size() || s[p] != '{') return false;
    ++p;
    EmitNode node;
    skip_ws(s, p);
    if (p < s.size() && s[p] == '}') { ++p; }
    else {
      while (true) {
        skip_ws(s, p);
        std::string key;
        if (!parse_string(s, p, key)) return false;
        skip_ws(s, p);
        if (p >= s.size() || s[p] != ':') return false;
        ++p;
        skip_ws(s, p);
        if (key == "id") { if (!parse_string(s, p, node.id)) return false; }
        else if (key == "parentId") {
          if (p < s.size() && s[p] == 'n') { if (!skip_value(s, p)) return false; }
          else if (!parse_string(s, p, node.parent_id)) return false;
        } else if (key == "kind") { if (!parse_string(s, p, node.kind)) return false; }
        else if (key == "name") { if (!parse_string(s, p, node.name)) return false; }
        else if (key == "text") { if (!parse_string(s, p, node.text)) return false; }
        else if (key == "raw") { if (!parse_string(s, p, node.raw)) return false; }
        else if (key == "flags") {
          if (p >= s.size() || s[p] < '0' || s[p] > '9') return false;
          uint32_t v = 0;
          while (p < s.size() && s[p] >= '0' && s[p] <= '9') { v = v * 10 + static_cast<uint32_t>(s[p] - '0'); ++p; }
          node.flags = v;
        } else if (key == "attrs") {
          if (!parse_attrs(s, p, node.attrs)) return false;
        } else {
          if (!skip_value(s, p)) return false;
        }
        skip_ws(s, p);
        if (p < s.size() && s[p] == ',') { ++p; continue; }
        if (p < s.size() && s[p] == '}') { ++p; break; }
        return false;
      }
    }
    if (node.id.empty()) return false;
    nodes.push_back(std::move(node));
    skip_ws(s, p);
    if (p < s.size() && s[p] == ',') { ++p; continue; }
    if (p < s.size() && s[p] == ']') { ++p; return true; }
    return false;
  }
  return false;
}

struct OutBuf {
  std::string code;
  size_t u16 = 0;
  bool line_start = true;

  void append(const std::string& s) {
    if (s.empty()) return;
    code.append(s);
    append_u16_len(s, u16);
    line_start = (s.back() == '\n');
  }
  void append_char(char c) {
    code.push_back(c);
    ++u16;
    line_start = (c == '\n');
  }
};

struct Mapping {
  int idx;
  size_t start_u16;
  size_t end_u16;
};

struct EmitOptions {
  std::string indent = "  ";
  bool minify = false;
  bool preserve_comments = true;
  bool pretty = true;
  int max_indent_depth = 64;
  bool preserve_set = false;
};

EmitOptions parse_options(const std::string& json) {
  EmitOptions opt;
  size_t p = 0;
  skip_ws(json, p);
  if (p >= json.size() || json[p] != '{') return opt;
  ++p;
  skip_ws(json, p);
  if (p < json.size() && json[p] == '}') return opt;
  while (p < json.size()) {
    skip_ws(json, p);
    std::string key;
    if (!parse_string(json, p, key)) break;
    skip_ws(json, p);
    if (p >= json.size() || json[p] != ':') break;
    ++p;
    skip_ws(json, p);
    if (key == "indent") {
      if (!parse_string(json, p, opt.indent)) break;
    } else if (key == "minify" || key == "preserveComments" || key == "pretty") {
      if (p < json.size() && json[p] == 't') {
        if (!skip_value(json, p)) break;
        if (key == "minify") opt.minify = true;
        else if (key == "preserveComments") { opt.preserve_comments = true; opt.preserve_set = true; }
        else opt.pretty = true;
      } else if (p < json.size() && json[p] == 'f') {
        if (!skip_value(json, p)) break;
        if (key == "minify") opt.minify = false;
        else if (key == "preserveComments") { opt.preserve_comments = false; opt.preserve_set = true; }
        else opt.pretty = false;
      } else {
        break;
      }
    } else if (key == "maxIndentDepth") {
      if (p < json.size() && json[p] >= '0' && json[p] <= '9') {
        int v = 0;
        while (p < json.size() && json[p] >= '0' && json[p] <= '9') { v = v * 10 + (json[p] - '0'); ++p; }
        if (v >= 0 && v <= 512) opt.max_indent_depth = v;
      }
    } else {
      if (!skip_value(json, p)) break;
    }
    skip_ws(json, p);
    if (p < json.size() && json[p] == ',') { ++p; continue; }
    break;
  }
  if (opt.minify) opt.pretty = false;
  if (!opt.preserve_set) opt.preserve_comments = !opt.minify;
  return opt;
}

bool is_ident_codepoint_byte(unsigned char c) {
  return c >= 0x80 || std::isalnum(c) != 0 || c == '_' || c == '$';
}

}  // namespace

std::string emitHtmlAstJson(const std::string& dto_json, const std::string& options_json, std::string& error) {
  error.clear();
  std::vector<EmitNode> nodes;
  if (!parse_nodes(dto_json, nodes)) {
    error = "invalid-nodes-json";
    return std::string();
  }
  EmitOptions opt = parse_options(options_json);
  OutBuf buf;
  std::vector<Mapping> mappings;
  mappings.reserve(nodes.size());

  if (!nodes.empty()) {
    // 构建 parentId -> children 索引（数组顺序即文档先序，兄弟顺序自然保持）
    std::unordered_map<std::string, int> by_id;
    by_id.reserve(nodes.size() * 2);
    for (size_t i = 0; i < nodes.size(); ++i) by_id.emplace(nodes[i].id, static_cast<int>(i));
    int root_idx = 0;
    for (size_t i = 0; i < nodes.size(); ++i) {
      if (nodes[i].kind == "document") { root_idx = static_cast<int>(i); break; }
    }
    for (size_t i = 0; i < nodes.size(); ++i) {
      if (static_cast<int>(i) == root_idx) continue;
      auto it = by_id.find(nodes[i].parent_id);
      int parent = (it != by_id.end() && it->second != static_cast<int>(i)) ? it->second : root_idx;
      nodes[parent].children.push_back(static_cast<int>(i));
    }

    auto write_indent = [&](int depth) {
      if (opt.minify || !opt.pretty) return;
      if (!buf.line_start) buf.append_char('\n');
      int d = std::min(depth, opt.max_indent_depth);
      for (int k = 0; k < d; ++k) buf.append(opt.indent);
    };

    struct Frame {
      int idx;
      size_t child_pos;
      int depth;
      bool entered;
      size_t map_start_u16;
      bool map_active;
      bool structural_children;
      bool raw_or_leaf;
      bool inline_children;
      bool parent_inline;
      bool in_pre;
    };

    std::vector<Frame> stack;
    stack.push_back({root_idx, 0, 0, false, 0, false, false, false, false, false, false});

    while (!stack.empty()) {
      Frame& f = stack.back();
      EmitNode& node = nodes[f.idx];
      if (!f.entered) {
        f.entered = true;
        if (node.kind == "document") {
          f.structural_children = !node.children.empty();
          f.raw_or_leaf = false;
          f.inline_children = false;
          continue;
        }
        if (node.kind == "comment" && !opt.preserve_comments) {
          stack.pop_back();
          continue;
        }
        f.map_start_u16 = buf.u16;
        f.map_active = true;

        if (node.kind == "doctype") {
          if (!f.parent_inline) write_indent(f.depth);
          if (!node.raw.empty()) buf.append(node.raw);
          else if (!node.text.empty()) buf.append(node.text);
          else buf.append("<!DOCTYPE html>");
          if (buf.u16 > f.map_start_u16) mappings.push_back({f.idx, f.map_start_u16, buf.u16});
          stack.pop_back();
          continue;
        }
        if (node.kind == "text") {
          std::string text = (opt.minify && !f.in_pre) ? collapse_ws(node.text) : node.text;
          buf.append(escape_text(text));
          if (buf.u16 > f.map_start_u16) mappings.push_back({f.idx, f.map_start_u16, buf.u16});
          stack.pop_back();
          continue;
        }
        if (node.kind == "comment") {
          if (!f.parent_inline) write_indent(f.depth);
          buf.append("<!--");
          buf.append(escape_comment(node.text));
          buf.append("-->");
          if (buf.u16 > f.map_start_u16) mappings.push_back({f.idx, f.map_start_u16, buf.u16});
          stack.pop_back();
          continue;
        }
        // element
        if (!f.parent_inline) write_indent(f.depth);
        const std::string tag = node.name.empty() ? "div" : node.name;
        const std::string lower_tag = [&]() {
          std::string t = tag;
          std::transform(t.begin(), t.end(), t.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
          return t;
        }();
        bool is_void = (node.flags & 1) != 0 || void_tags().count(lower_tag) > 0;
        buf.append_char('<');
        buf.append(tag);
        for (const auto& a : node.attrs) {
          buf.append_char(' ');
          buf.append(a.first);
          buf.append("=\"");
          buf.append(escape_attr(a.second));
          buf.append_char('"');
        }
        const bool self_close_tag = (node.flags & 2) != 0 && node.children.empty() && !is_void;
        if (self_close_tag) buf.append(" />");
        else buf.append_char('>');

        if (is_void || self_close_tag) {
          if (buf.u16 > f.map_start_u16) mappings.push_back({f.idx, f.map_start_u16, buf.u16});
          stack.pop_back();
          continue;
        }
        if (raw_text_tags().count(lower_tag) > 0) {
          for (int ci : node.children) {
            const EmitNode& cn = nodes[ci];
            if (cn.kind == "text") buf.append(cn.text);
          }
          buf.append("</");
          buf.append(tag);
          buf.append_char('>');
          if (buf.u16 > f.map_start_u16) mappings.push_back({f.idx, f.map_start_u16, buf.u16});
          stack.pop_back();
          continue;
        }
        bool has_text = false;
        bool has_other = false;
        for (int ci : node.children) {
          if (nodes[ci].kind == "text") {
            if (!opt.minify || !nodes[ci].text.empty()) has_text = true;
          } else {
            has_other = true;
          }
        }
        f.structural_children = has_other;
        // 只要包含直接文本子节点，该元素内部保持行内紧凑，避免注入多余空白改变文本渲染
        f.inline_children = has_text;
        f.raw_or_leaf = false;
        continue;
      }

      // 已进入节点，处理子节点或收尾
      if (node.kind == "document") {
        if (f.child_pos < node.children.size()) {
          int child_idx = node.children[f.child_pos++];
          stack.push_back({child_idx, 0, 0, false, 0, false, false, false, false, f.inline_children, f.in_pre});
          continue;
        }
        if (opt.pretty && !opt.minify && !buf.line_start) buf.append_char('\n');
        stack.pop_back();
        continue;
      }

      // 普通 element（非 raw / void）
      if (f.child_pos < node.children.size()) {
        int child_idx = node.children[f.child_pos++];
        std::string parent_tag = node.name;
        std::transform(parent_tag.begin(), parent_tag.end(), parent_tag.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
        bool child_pre = f.in_pre || parent_tag == "pre" || parent_tag == "textarea";
        stack.push_back({child_idx, 0, f.depth + 1, false, 0, false, false, false, false, f.inline_children, child_pre});
        continue;
      }
      const std::string tag = node.name.empty() ? "div" : node.name;
      if (f.structural_children && !f.inline_children && opt.pretty && !opt.minify) write_indent(f.depth);
      buf.append("</");
      buf.append(tag);
      buf.append_char('>');
      if (f.map_active && buf.u16 > f.map_start_u16) mappings.push_back({f.idx, f.map_start_u16, buf.u16});
      stack.pop_back();
    }
  }

  std::string result;
  result.reserve(buf.code.size() + mappings.size() * 36 + 64);
  result.append("{\"code\":");
  json_escape_append(buf.code, result);
  result.append(",\"mappings\":[");
  for (size_t i = 0; i < mappings.size(); ++i) {
    if (i > 0) result.push_back(',');
    result.append("{\"id\":");
    json_escape_append(nodes[mappings[i].idx].id, result);
    result.append(",\"start\":");
    result.append(std::to_string(mappings[i].start_u16));
    result.append(",\"end\":");
    result.append(std::to_string(mappings[i].end_u16));
    result.push_back('}');
  }
  result.append("],\"emittedNodes\":");
  result.append(std::to_string(mappings.size()));
  result.append(",\"bytes\":");
  result.append(std::to_string(buf.code.size()));
  result.append(",\"utf16Length\":");
  result.append(std::to_string(buf.u16));
  result.append(",\"engine\":\"cpp-codegen\"}");
  return result;
}

std::string emitTokensString(const std::string& source, const uint32_t* tokens, size_t token_u32_count,
                             int mode, std::string& error) {
  error.clear();
  if (token_u32_count % 4 != 0) {
    error = "token-stride-must-be-4";
    return std::string();
  }
  // 一次性顺序把 UTF-16 偏移映射为字节偏移（token 按源码顺序单调非递减）
  size_t cur_byte = 0;
  size_t cur_u16 = 0;
  auto advance_to = [&](size_t target_u16) -> size_t {
    while (cur_byte < source.size() && cur_u16 < target_u16) {
      unsigned char c = static_cast<unsigned char>(source[cur_byte]);
      size_t step = (c & 0xc0) == 0x80 ? 1 : (c < 0x80 ? 1 : (c < 0xe0 ? 2 : (c < 0xf0 ? 3 : 4)));
      if (cur_byte + step > source.size()) step = 1;
      size_t units = (step == 4) ? 2 : ((c & 0xc0) == 0x80 ? 0 : 1);
      cur_u16 += units;
      cur_byte += step;
    }
    // 对齐到 UTF-8 边界
    while (cur_byte < source.size() && (static_cast<unsigned char>(source[cur_byte]) & 0xc0) == 0x80) ++cur_byte;
    return cur_byte;
  };

  std::string out;
  out.reserve(source.size());
  const size_t count = token_u32_count / 4;
  bool has_prev = false;
  size_t prev_byte_end = 0;
  unsigned char prev_first = 0;
  unsigned char prev_last = 0;
  uint32_t prev_kind = 0;

  for (size_t i = 0; i < count; ++i) {
    uint32_t su = tokens[i * 4 + 0];
    uint32_t eu = tokens[i * 4 + 1];
    uint32_t kind = tokens[i * 4 + 2] & 0xffffu;
    if (eu <= su) continue;
    if (mode == 0 && kind == 6) continue;  // 压缩模式默认去注释

    size_t sb = advance_to(su);
    // advance_to(eu) 后 cur_byte 位于 token 末尾，先保存再继续下一 token
    size_t eb = advance_to(eu);
    if (eb <= sb || eb > source.size()) continue;
    const std::string piece = source.substr(sb, eb - sb);
    const unsigned char first = static_cast<unsigned char>(piece.front());
    const unsigned char last = static_cast<unsigned char>(piece.back());

    if (has_prev) {
      bool gap_nl = false;
      bool gap_space = false;
      for (size_t g = prev_byte_end; g < sb && g < source.size(); ++g) {
        char gc = source[g];
        if (gc == '\n') gap_nl = true;
        if (gc == ' ' || gc == '\t' || gc == '\r' || gc == '\n' || gc == '\f') gap_space = true;
      }
      bool space = false;
      char out_ws = ' ';
      if (mode == 2) {
        // Token 原文间距重排：原文有空白则保留 1 个空格/换行，同时强制安全分隔
        space = gap_space;
        if (gap_nl) out_ws = '\n';
      } else if (gap_nl) {
        space = true;  // 保留换行避免改变 JS ASI 语义
        out_ws = '\n';
      } else if (is_ident_codepoint_byte(prev_last) && is_ident_codepoint_byte(first)) {
        space = true;
      } else if ((prev_last == '+' && first == '+') || (prev_last == '-' && first == '-')) {
        space = true;
      } else if (prev_last == '/' && (first == '/' || first == '*')) {
        space = true;
      } else if (prev_kind == 7 && first == '.') {
        space = true;
      }
      if (mode == 2) {
        if (is_ident_codepoint_byte(prev_last) && is_ident_codepoint_byte(first)) space = true;
        if ((prev_last == '+' && first == '+') || (prev_last == '-' && first == '-')) space = true;
      }
      if (space) out.push_back(out_ws);
    }
    out.append(piece);
    has_prev = true;
    prev_byte_end = eb;
    prev_first = first;
    prev_last = last;
    prev_kind = kind;
  }
  (void)prev_first;
  return out;
}

}  // namespace web3d_codegen
