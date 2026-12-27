# 原生编辑器内核、SPA / 多 HTML、鲁棒解析与 AGPL-3.0

## 1. 编辑器内核：Rust + C++ + 内嵌 Node.js（无 wasm）

编辑器不再使用 `esbuild-wasm` 或 `esbuild.wasm`（`readVendorWasm` / `vendorWasm` 通道已移除），编译内核在桌面壳主进程的 Node.js 运行时中执行，由 Rust 与 C++ 原生扩展辅助：

| 层 | 模块 | 职责 |
|---|---|---|
| Rust `rust-core` 0.3.0 | `analyzeCode` | 按 UTF-8 字节安全扫描 import / export / 声明符号 / 括号与字符串平衡诊断；原有 `ggbZipIndex` / `ggbScriptScan` / `fnv1a64Hex` / `searchText` |
| C++ `cpp-render` 0.2.2 | `sourceLineIndex` / `utf8Valid` | UTF-16 码元行偏移索引（与 JS 字符串索引一致）、严格 UTF-8 校验；原有 `inflateRaw`（自包含 RFC1951）、`zipCrc32`、`downsampleRgba` |
| Node.js 内嵌运行时 | `compiler.ts` + `vite-runtime.ts` | 使用内嵌 `esbuild` **原生二进制**完成 TS/JS 转译、虚拟文件打包以及 AI 生成 React/Vue 项目的 Vite 构建 |

链路：`packages/desktop-shell/src/main/compiler.ts` → IPC `web3d:desktop:compile-source` / `bundle-virtual` → `packages/preview-runtime/src/compiler/transpile.ts` 与 `bundle.ts`。渲染进程不再加载任何编译用 WebAssembly；`scripts/build/build-vendor.mjs` 仅分发 3D 引擎与物理运行时（havok.wasm 属于 3D 物理引擎运行时，非编辑器编译内核）。

## 2. 生成代码与蓝图归入选项卡页面

底部常驻的 `BottomPanel`（生成代码 / 项目 / 控制台 / 数据表）已移出中央工作区，改为从「文件」选项卡的「生成代码 / 控制台 / 数据表」打开的宽屏选项卡页面；蓝图编辑器同样从「蓝图」选项卡打开宽屏页面。默认主页只有标题栏、选项卡、左侧目录与中央 16:9 空白画布。

## 3. SPA 与多 HTML 的页面个数语义

`ProjectDocument.outputMode?: 'spa' | 'multi-html'`：

- **多 HTML**：页面数 = 独立 HTML 文件数，左侧目录显示 `01-xxx.html` 等文件名；发布多文件包（每页独立 HTML）。
- **SPA 单页应用**：页面数 = 应用内步骤数，左侧 `SpaStepExplorer` 以「步骤 01…N」逐条展示，可展开每一步查看块列表并进入编辑；发布时强制输出单个 `index.html`，附 `data-spa-step` 标记、`SPA_STEP_SCRIPT` 逐步导航（上一步/下一步/步骤清单/方向键/深链）与步骤总览。

在「发布」选项卡通过「形态」下拉切换，底部状态栏同步显示「SPA · N 步骤」或「多 HTML · N 文件」。

## 4. 鲁棒 HTML / JS / CSS 解析

`@web3d/web-source-parser`（`packages/web-source-parser`）提供永不抛错的容错扫描：

- `parseHtml`：容忍 BOM、CRLF、畸形属性、未闭合引号/标签/注释、错位闭合、DOCTYPE/CDATA；输出标签树、script/style/link、`data-spa-step` 步骤与诊断；
- `parseCss`：容忍未闭合注释/字符串/大括号，提取规则、声明、`@import` 与 `url()`；
- `parseJs`：容忍畸形引号与括号，提取 import / export / 声明符号与诊断；
- `parseWebSourceBundle` 与 `extractHtmlSteps` 供「源码与编译」双视图（鲁棒解析摘要、编译产物内联预览）与 SPA 步骤抽取共用。

## 5. 许可证：AGPL-3.0

本项目采用 **GNU Affero General Public License v3.0（AGPL-3.0）**：

- 根目录 `LICENSE` 为 GNU 官方 AGPL-3.0 全文；
- `package.json` 与 `electron-builder.yml` 声明 `AGPL-3.0`，安装包附 `resources/LICENSE`，「关于」对话框显示许可证；
- `scripts/checks/check-licenses.mjs` 校验项目自身许可与 `LICENSE` 文件，同时继续对第三方直接依赖执行 MIT/Apache-2.0/BSD 等白名单（禁止第三方 AGPL/GPL 依赖污染依赖树）。

## 6. 验证

- `npm test` 325/325（新增 Rust/C++ 内核对照、原生编译、SPA 步骤、鲁棒解析等测试）；
- Electron 40.8.5 端到端：`readVendorWasm` 通道不存在，`compileSource` 返回 `rust-core=0.3.0` / `cpp-render=0.2.2` 且转译去除 TS 类型；中央工作区无底部面板，生成代码在选项卡抽屉内；SPA 模式步骤可展开；鲁棒解析摘要输出 HTML 8 标签 / 1 脚本 / CSS 3 规则 / JS 5 导入 2 导出。
