#pragma once

#include <string>

namespace web3d_ast {

// 把 UTF-16 偏移补丁数组应用到原始 HTML，返回补丁后的源码；失败时 error 非空。
std::string applySourcePatches(const std::string& source, const std::string& patches_json, std::string& error);

// 快速字节级标签/属性计数，用于与 Rust 结构索引交叉校验。
std::string htmlTagScan(const std::string& source);

}  // namespace web3d_ast
