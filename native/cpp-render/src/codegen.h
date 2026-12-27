#pragma once

#include <cstdint>
#include <string>

namespace web3d_codegen {

// C++ HTML AST 代码发射器：
// 输入扁平节点 DTO JSON（含 id/parentId/kind/name/text/raw/attrs/flags）与格式化选项 JSON，
// 输出 {"code":..., "mappings":[{"id","start","end"}], ...}（mappings 为生成代码的 UTF-16 区间）。
// 迭代式栈遍历，不递归，适配超深 DOM；失败时 error 非空。
std::string emitHtmlAstJson(const std::string& dto_json, const std::string& options_json, std::string& error);

// 基于 Rust 词法 token 流（扁平 uint32：startU16,endU16,kindPacked,flags）重排生成代码：
// mode 0 = 安全压缩（保留必要空格与换行避免改变 JS ASI 语义），1 = 压缩但保留注释，2 = 单空格重排。
std::string emitTokensString(const std::string& source, const uint32_t* tokens, size_t token_u32_count,
                             int mode, std::string& error);

}  // namespace web3d_codegen
