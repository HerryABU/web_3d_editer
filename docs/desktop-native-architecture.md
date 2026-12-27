# 桌面原生架构决策：Electron（Node.js）+ Rust + C++

日期：2026-12-26
状态：**已定稿并落地**（取代 `html-publish-and-desktop-stack.md` 第 3 节的 Tauri/Go 建议；实现状态见第 7 节）

## 1. 最终结论

| 层 | 技术 | 结论 |
|---|---|---|
| 桌面壳 + Node.js 系 | **Electron**（主进程 Node.js、渲染进程 Chromium） | **固定**。改为「原生壳」的 Tauri 方案移除：系统 WebView 版本差异对大型编辑器不可控，兼容性无法保证 |
| 编辑内核 | TypeScript 纯函数（formula / project-model / codegen / scene） | 不动，跨宿主复用 |
| 原生计算与 I/O | **Rust**（`native/rust-core`，napi-rs → Node-API `.node`） | 新增。搜索、哈希、打包压缩、资源管线、watcher 等 CPU/IO 热点 |
| 原生渲染与像素 | **C++**（`native/cpp-render`，Node-API `.node`） | 新增。缩略图重采样、像素/图像后处理、对接既有 C/C++ 库（物理、模型导入、纹理解码） |
| 页面渲染介入 | **Chromium 自带 C++ 合成器 + Skia**（Electron 内建） | 通过离屏 BrowserWindow 的 `printToPDF` / `capturePage` / OSR 驱动，不在 JS 里重造 HTML 渲染器 |
| Go | — | **移除**。不再作为 CLI / sidecar 选项 |

一句话：**Electron 负责壳与 Node.js 编排，Rust 负责原生计算/IO，C++ 负责渲染热路径与第三方原生库，页面渲染介入交给 Electron 内嵌的 Chromium/Skia。**

## 2. 为什么不是「全 Node」或「换壳」

- **不换 Tauri**：编辑器依赖 Chromium 的 DOM/CSS 行为、WebGL 一致性、`printToPDF`（Skia 矢量 PDF）、`webContents` 离屏渲染与 IPC 模型。WebView2 / WKWebView / WebKitGTK 版本碎片化会让「页面设计所见即所得」和 3D 渲染结果不可复现。
- **不把 Node 层换成 Go/Rust**：主进程的窗口、菜单、协议、文件对话框、IPC、`utilityProcess`、`printToPDF` 全部绑定 Electron 的 Node.js 运行时；换语言等于重写壳，且 N-API 生态（esbuild、node-gyp、napi-rs）本身就是 Node.js 系。
- **Go 不要**：既有 Rust 统一原生层，再引 Go 会多一套 GC 运行时、多一份二进制产物和许可证审查，收益仅是 CLI 更简单。

## 3. 分层与进程边界

```
┌──────────────────────────── Electron 渲染进程（sandbox，无 Node） ────────────────────────────┐
│  React/TS 编辑器 UI · 页面设计(DOM/CSS) · 3D 舞台(WebGL: three/babylon/playcanvas)             │
│  WASM: esbuild-wasm / rapier / KaTeX        ← 不允许直接 load .node（含 Web Worker）            │
└───────────────────────────────────────┬────────────────────────────────────────────────────┘
                                        │ preload contextBridge（白名单 IPC）
┌───────────────────────────────────────▼──── Electron 主进程（Node.js / TS） ───────────────────┐
│ 窗口/菜单/协议 · 项目读写 · publishHtml 编排 · 离屏渲染控制 · 原生桥 @web3d/native-bridge      │
│   ├─ Rust: native/rust-core  → rust-core.node（搜索/哈希/打包/资源）                            │
│   ├─ C++ : native/cpp-render → cpp-render.node（像素重采样/图像后处理/原生库绑定）              │
│   └─ 回退: 纯 TS 实现（任何原生二进制缺失时编辑器仍可运行）                                     │
└───────────────┬─────────────────────────────────────────────┬─────────────────────────────────┘
                │ utilityProcess（重任务，可崩可重启）           │ Chromium 原生渲染（C++/Skia）
                ▼                                             ▼
         Rust/C++ 原生扩展工作线程                    隐藏/离屏 BrowserWindow
         (N-API async work / 线程安全函数)              printToPDF（矢量）· capturePage（像素）· OSR
```

硬性规则：

1. **只用 Node-API（N-API）**：Rust 用 napi-rs，C++ 用 `node_api.h`（或 node-addon-api）。禁止 V8 API / NAN —— N-API 有跨 Node/Electron 版本的 ABI 稳定性，升级 Electron 不需要重编原生模块。
2. **`.node` 只在主进程或 `utilityProcess` 加载**：Electron 文档明确 `process.dlopen` 非线程安全，禁止在渲染进程和 Web Worker 中加载；渲染进程只能走 preload 暴露的 IPC。
3. **原生调用不阻塞事件循环**：耗时函数一律 async（napi-rs `AsyncTask` / N-API async work），主进程只做编排。
4. **每个原生能力必须有 TS 回退**：`@web3d/native-bridge` 统一加载 `.node`、校验导出形状；缺失或版本不匹配时透明回退并在 `describe()` 里标出 `loaded: false`。
5. **打包**：预编译二进制按 `win32-x64` / `darwin-arm64` 等目录随应用分发；当前实现由 electron-builder `extraResources` 把 `packages/native-bridge/native` 复制到 `resources/native`（`.node` 不进入 asar），主进程按 `WEB3D_NATIVE_ROOT` > 打包 `resources/native` > 开发 `packages/native-bridge/native` 解析后加载（`resolveDesktopPaths().nativeRoot`）。
6. **许可证合规**：Rust crate 与 C/C++ 库同样受 `licenses.json` 白名单约束（MIT / Apache-2.0 / BSD / zlib / ISC），GPL/LGPL/MPL 不得进入。

## 4. 职责划分

| 能力 | 归属 | 说明 |
|---|---|---|
| 项目模型、公式、代码生成、发布 HTML | TS 纯函数 | 与宿主无关，可单测 |
| 项目文件读写、对话框、菜单、窗口、自动更新 | Electron 主进程 TS | Node.js 系，固定 |
| 全文搜索、内容哈希、确定性打包（zip）、批量资源拷贝 | **Rust** `rust-core` | CPU/IO 密集，std 优先，避免重复造大 crate |
| 缩略图/截图重采样、像素级后处理、图像编解码 | **C++** `cpp-render` | 直接处理 `NativeImage` 位图，零拷贝缓冲 |
| 物理/模型导入/纹理解码等既有 C/C++ 库 | **C++** `cpp-render` | 通过 Node-API 封装，一个库一个子模块 |
| HTML→PDF / 页面截图 / 页面离屏渲染 | **Chromium/Skia（Electron 内建）** | 主进程创建隐藏或 offscreen 窗口，`printToPDF` / `capturePage` |
| 3D 画面 | 渲染进程 WebGL + WASM | 真 WebGL 导出复用 `compileScene` + `bundleVirtualFiles` |

### 页面介入渲染的三条链路

1. **编辑态**：页面设计视图 = DOM/CSS 排版（与导出 HTML 同构），3D 演示块 = 页面内 WebGL 舞台；曝光在 Chromium 合成器 / GPU 进程，不在 JS 里做布局渲染。
2. **导出/预览态**：主进程新建隐藏窗口加载 `publishHtml` 产物（单文件或本地临时目录），`webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })` 得到 **Skia 矢量 PDF**（文字可选、可检索），`capturePage()` 得到位图截图；截图交给 C++ 层做目标尺寸重采样 → 缩略图 / 封面。
3. **重任务**：批量导出多页/多项目放进 `utilityProcess`，内部调用 Rust 打包与哈希，避免阻塞主窗口事件循环。

## 5. 构建链与当前状态

- **Node/Electron**：已就绪（Node 22.23.4、Electron 40.8.5、node-gyp 头文件缓存 22.14.0/24.13.0）。
- **C++**：VS Community 18 MSVC 14.52 + Windows SDK 10.0.22621，`native/cpp-render` 用 `node-gyp` 编译。
- **Rust**：已就绪（`cargo 1.101.0` / `rustc 1.101.0`，`stable-x86_64-pc-windows-msvc`）；`scripts/native/build-native.mjs` 通过 `homedir/.cargo/bin` 定位 `cargo`，工具链缺失时仍跳过而不阻塞其他构建。
- 构建命令：`npm run native:build`（可加 `-- --only rust` / `-- --only cpp`），产物输出到 `packages/native-bridge/native/<platform>-<arch>/`。

## 6. 对 HTML 发布体系的影响

- 发布产物（交互式 HTML / 3D HTML / 多页单文件或多文件）仍由 `publishHtml` 纯 TS 生成，**不依赖任何原生层**。
- 原生层只增强交付：Rust 做产物打包与校验哈希，C++ 做缩略图，Chromium/Skia 做 PDF 与预览图。
- 二阶段「3D HTML 真 WebGL」仍在渲染进程完成，Rust 可选编 wasm32 复用同一份计算代码，但不是前置条件。

## 7. 落地状态（2026-12-26）

| 项 | 位置 | 状态 |
|---|---|---|
| 原生桥（加载 / 校验 / 回退） | `packages/native-bridge` | 已实现，17 项单测全部通过（含 C++ 与 Rust 两个真实二进制对照） |
| C++ 渲染扩展 | `native/cpp-render`（纯 `node_api.h`，无第三方依赖） | **已实际编译**：`packages/native-bridge/native/win32-x64/cpp-render.node`，与 TS 回退逐字节一致 |
| Rust 计算扩展 | `native/rust-core`（napi-rs） | **已实际编译**：`packages/native-bridge/native/win32-x64/rust-core.node`（264 KB），FNV-1a 64 哈希与文本搜索逐条对拍一致 |
| 页面渲染服务 | `packages/desktop-shell/src/main/page-render.ts` + `electron-page-render-host.ts` | 已实现，5 项单测 |
| 构建命令 | `npm run native:build [-- --only rust|cpp]` | 工具链缺失跳过、编译失败返回 1；已处理本机 node-gyp 缓存 `x64/node.lib` 与 `Release/node.lib` 布局差异 |
| 原生运行时注入主进程 | `desktop-shell/src/main/main.ts` + `paths.ts` + `electron-builder.yml` | `whenReady` 里 `createNativeRuntime({ loader: { nativeRoot: paths.nativeRoot } })` 并输出 `native layers: rust-core=0.1.0, cpp-render=0.1.0`；打包配置 `extraResources` 追加 `../native-bridge/native → native`；主进程改相对路径导入 `native-bridge/src`（esbuild 直接打包） |
| 桌面 IPC 扩展 | `desktop-shell/src/main/{ipc,vendor-assets,preload}.ts` | 白名单 IPC：`renderThumbnail`（选项收敛 320–1920 / 200–1200 / 40–480 / 24–300，默认 800×500→160×100，位图长度校验）、`nativeInfo`、`vendorAsset`（仅 `three.mjs` / `babylon.mjs` / `rapier.mjs` / `havok.mjs` / `havok.wasm`，且必须在 `editorDistDir/vendor` 之下） |
| 页面列表缩略图 UI | `editor-shell/src/app/page-thumbnail.ts` + `layout/pages/PageThumbnail.tsx` + `layout/desktop/DesktopBadge.tsx` | 桌面壳有 `renderThumbnail` 才启用（浏览器回退序号 + 图标）；320ms 防抖、LRU 120 条缓存（键含索引 / 项目名 / 变量 / 标题 / 副标题 / 块）、BGRA→RGBA→PNG data URL；顶栏徽标增加原生层状态圆点（`data-native-loaded/total`，全加载 `.is-ok`，否则 `.is-fallback`） |
| 3D HTML 真 WebGL 舞台 | `project-codegen/src/publish/scene-stage.ts` + `publish-html.ts` + `block-html.ts`；编辑器 `html-export.ts` + `vendor-assets.ts` | 单文件内联 vendor（`data-pub-vendor`）+ iframe `srcdoc` 舞台，多文件共享 `assets/scene.js` + `vendor/*.mjs`；详见 `html-publish-and-desktop-stack.md` 第 2 节 |

Electron 40.8.5 实测（`file://` 桌面运行时，主进程直接调用页面渲染服务）：

- PDF：隐藏窗口加载临时 HTML，`printToPDF({ pageSize: 'A4', landscape: true })` 返回 6122 字节，文件头 `%PDF-`（Chromium/Skia 矢量管线）。
- 缩略图：离屏窗口 `capturePage` 得到 400×300 BGRA 位图，经 C++ 扩展 `downsampleRgba` 重采样为 16×12（768 字节），采样值 `145,61,11,255` 对应测试页背景 `#0b3d91`；共 49 种颜色，确认不是空白帧。每次渲染后隐藏窗口关闭、临时目录清理。
- 注意：`destroy()` 最后一个窗口会触发 Electron 默认的 `window-all-closed` 退出行为；编辑器主窗口常驻时不受影响，纯工具模式下需自行监听该事件。
- Rust 扩展：`npm run native:build -- --only rust` 在 `rustc 1.101.0` 下编译成功，`rust-core.node` 264 KB；对照测试验证 `fnv1a64Hex`（`''`/`'a'`/`'hello'`/`'foobar'`/`'中文'`）、`searchText`（大小写敏感/不敏感、空查询、含 emoji 的列号）与 TS 回退完全一致。

后续接入点：

1. ~~`rustc` 就绪后执行 `npm run native:build -- --only rust`~~ —— 已完成，Rust 条件测试已启用并通过。
2. **导出入口已接入**（2026-12-26 第二轮）：
   - TopBar 新增「导出 HTML ▾」面板（层级自动判定：交互式 HTML / 3D HTML / 多页 HTML；打包方式单文件或多文件；逻辑预设 ppt / scroll / plain）与「导出 PDF」按钮（桌面壳有 `renderPdf` 才可用，浏览器版禁用并提示）。
   - 桌面壳新增白名单 IPC `web3d:desktop:render-pdf`（preload `renderPdf(html, options)` → 主进程 `renderHtmlToPdf(html, createElectronPageRenderHost(), options)`），选项在 handler 内白名单过滤。
   - PDF 源由 `publishPdfSource(project)` 生成：plain 平铺单文件 + `@media print` 每张 `.pub-page` 独立分页、无翻页脚本/控件。
   - Electron 40.8.5 端到端实测（file:// 加载 `editor-shell/dist` + 真实 preload）：`导出 HTML` 单文件 16,771 B（plain、0 script、1 页）、多文件 ZIP 18,186 B（PK 头，含 `smoke-deck/index.html` 与 `smoke-deck/assets/publish.js`，选多文件时预设禁用）、`导出 PDF` 24,527 B（`%PDF-` 头）；日志输出「已导出 HTML 成品 / 已导出 PDF」。
3. ~~把 `@web3d/native-bridge` 的运行时注入打包后的主进程；缩略图 UI 与 3D HTML 的真 WebGL 舞台~~ —— 已完成（2026-12-26 第三轮，见下）。

### 第三轮实测（2026-12-26，Electron 40.8.5 编辑器端到端）

环境：`file://` 加载真实 `packages/editor-shell/dist/index.html` + 真实 `dist/preload.cjs` + 真实 `registerDesktopIpc`（`createNativeRuntime` / `renderHtmlThumbnail` / `renderHtmlToPdf` / `readVendorAsset`）；由脚本驱动界面点击，下载经 `session.on('will-download')` 落盘校验。

- **原生层**：日志 `native layers` 两层均 `loaded: true, version: 0.1.0`；顶栏徽标 `桌面壳 · Electron 40.8.5`，`data-native-loaded="2"` / `data-native-total="2"`，圆点 class `desktop-native-dot is-ok`，title `运行在 Electron 桌面壳中 · win32 · 原生 2/2：rust-core ✓ 0.1.0；cpp-render ✓ 0.1.0`。
- **缩略图**：页面列表渲染 `<img class="page-thumb">`，160×100 PNG data URL（空白页 1,926 字符）；点击功能区「3D 演示 → 插入 3D 演示」后页面 1 块 `scene3d`，320ms 防抖后缩略图自动刷新（12,702 字符，`changed=true`），证明离屏 `capturePage` → C++ `downsampleRgba` → 缓存键随内容失效的整条链路在编辑器内生效。
- **导出单文件 HTML**：`web3d-project.html` **5,189,213 字节（5,067.6 KB）**；包含 `blk-scene3d-live`、`data-scene-stage`、`data-pub-scene`、`data-pub-vendor="three.mjs"`、`data-pub-vendor="rapier.mjs"`、`IntersectionObserver` 舞台脚本，且不引用外部 `assets/scene.js`；控制台日志「已导出 HTML 成品 web3d-project.html（3D HTML · 真实 WebGL 舞台 · 单文件 · 1 页 · 5067.6 KB · 预设 静态长页）」；面板自动判定层级 `3D HTML`（`data-export-tier="three"`）。
- **导出多文件 HTML**：格式切到 `multi-file` 后预设选择器自动禁用；`web3d-project-html.zip` **5,168,325 字节**，含 `index.html`、`assets/scene.js`、`vendor/three.mjs`、`vendor/rapier.mjs`。
- **导出 PDF**：`web3d-project.pdf` **760,185 字节**，文件头 `%PDF-`。
- 上一轮直接调 `publishHtml` 的产物在 Electron 中的真实渲染复测：iframe `srcdoc` 已挂载，`canvas` 846×418，`WebGL 2.0 (OpenGL ES 3.0 Chromium)`，`glError=0`，`data-engine="three.js r188"`，截图采样 197 种颜色（非空白）。
- **NSIS 安装包**：`Web3D-Studio-Setup-0.1.0.exe` **161,702,744 字节（154.2 MB）**，sha256 `9bd15eac840325fd8856e1c43aa545a9bc932ea4606557af8180297861146742`；`win-unpacked/resources` 含 `editor/`（`index.html` + `assets/` + `vendor/` 7 个文件：`three.mjs`、`rapier.mjs`、`babylon.mjs`、`havok.mjs`、`havok.wasm`、`playcanvas.mjs`、`esbuild.wasm`）与 `native/win32-x64/{rust-core.node 264,704 B, cpp-render.node 750,592 B}`；打包后 `Web3D Studio.exe` 在 `WEB3D_DESKTOP_SMOKE=1` 下启动并以退出码 0 结束（探针通过）。安装包无代码签名证书，SmartScreen 会提示未知发布者。
- **环境注意**：本轮重建安装包时，WorkBuddy 宿主进程持有旧 `release/win-unpacked/resources/{app,default_app}.asar` 的文件句柄，electron-builder 清空旧 `win-unpacked` 时被宿主 safe-delete 拦截而失败；改用 `electron-builder ... -c.directories.output=release-next` 输出到新目录并把安装包移回 `release/`。`release/win-unpacked` 因此暂为旧的部分目录（`release/` 已被 gitignore），重启 WorkBuddy 释放句柄后重新运行 `npm run desktop:package` 即可刷新。
- 质量门：`tsc --noEmit` 0；`npm test` 255/255 通过；`check:licenses` / `check:dependencies` 通过；`editor-shell` 与 `desktop-shell` 构建成功。

## 代码词法 / 生成下沉三层内核与 VS Code 风格工作台（2026-12-27）

参考 VS Code 的「词法扫描 → Token 流驱动着色 / 折叠 / 大纲 / Minimap」模型，把代码解析可视化与代码生成下沉到 Rust / C++ / Node.js 三层内核，TS/React 只负责渲染与交互：

- **Rust 层（`rust-core` 0.5.0，`native/rust-core/src/code_lexer.rs`）**：显式语言状态机词法与结构扫描（HTML 数据态/标签态 + `<script>`/`<style>` 内嵌 JS/CSS、模板串/正则/块注释原子消费、UTF-8 字节到 UTF-16 偏移单调跟踪）。导出 `codeTokenize` 返回 TypedArray 紧凑载荷：`tokens`（stride=4，`kind | state<<16`）、`lineStarts`、`brackets`（含配对色深度）、`unmatched`、`tagPairs`、`folds`、`kindCounts`（22 类固定顺序）。Rust 输出与纯 TS 回退在全部样例上逐元素一致。
- **C++ 层（`cpp-render` 0.4.0，`native/cpp-render/src/codegen.cc`）**：`emitHtmlAst` 迭代栈式从 AST 扁平 DTO 发射 HTML（pretty/minify、`<pre>` 空白保护、注释保留策略、`<` 与属性转义、doctype 原样）并输出每个 AST 节点在生成码中的 UTF-16 映射区间；`emitTokens` 从 Rust Token 流重生成代码（去注释压缩且保留换行避免破坏 JS ASI、留注释压缩、原文空白重排）。
- **Node.js 层（`packages/desktop-shell/src/main/code-intel-kernel.ts`）**：编排 Rust 词法、C++ `htmlTagScan`/`emitHtmlAst`/`emitTokens` 与 V8 侧 parse5 / Acorn / PostCSS AST 校验，输出 Token 驱动符号大纲、交叉校验指标、耗时分解与诊断。IPC 频道：`codeTokenize`、`codeAstGenerate`、`codeTokenReemit`（preload 同名暴露，浏览器/无桥接自动回退纯 TS 实现）。
- **页面设计重构（`packages/editor-shell/src/layout/workbench/`）**：
  - `HtmlAstEditor` 与 `CodeWorkspace` 不再挤压在右侧 86vw / 72vw 抽屉，而是在 `App.tsx` 中以全幅 `workbench-fullstage` 工作台承载（关闭按钮一键返回画布）。
  - VS Code 结构组件：`WorkbenchFrame`（Activity Bar 图标栏 + Primary Sidebar + 编辑器 Tab + Breadcrumb 面包屑 + 可拖拽高度 Bottom Panel 多 Tab + 右侧检查器 + 蓝色状态栏）、`CodeSurface`（基于 `lineStarts` 与 Token 的虚拟滚动高亮行渲染、行号槽、折叠展开、缩进参考线、当前行/括号/标签配对高亮、点选区间，支持一键切换覆盖式高亮编辑 textarea 与 `<canvas>` Minimap 点击/拖动跳转）、`SymbolOutlineView`、`TokenStreamView`（22 类直方图点击过滤 + Token 表格）、`KernelDiagnosticsView`（Rust/C++/V8 交叉校验卡、耗时条、诊断跳行）。
  - 双向映射联动：AST 节点 ↔ C++ `mappings` 区间（选中 AST 节点高亮生成代码区间；点击生成代码经 `mappingAtOffset` 反查最深包含节点并联动检查器、面包屑与高亮）；支持 `应用到源码`、Token 重排对照预览与往返元素数一致性校验。

### 本轮实测记录

- Rust `cargo test --offline` 3/3；`npx tsc --noEmit` 0 错误；`npm test` 354/354 通过；`check:licenses` 与 `check:dependencies` 通过；`npm run desktop:build` 成功。
- Electron 40.8.5（无 `ELECTRON_RUN_AS_NODE`）+ CDP 实测：`nativeInfo()` 显示 `rust-core=0.5.0`、`cpp-render=0.4.0` 均 `loaded: true`；渲染进程 IPC `codeTokenize` / `codeAstGenerate`（`engine=cpp-codegen`、往返一致）/ `codeTokenReemit` 全部走原生层返回。
- AST 工作台全幅宽度 1426px（等于窗口宽度），高亮 Token span 按明暗主题正确着色（如 light 下 `tk-tag` `rgb(128,0,0)`、`tk-string` `rgb(163,21,21)`），Minimap canvas 正常绘制；多行 DOM 折叠点击后横幅显示「13 行已折叠」；底部 Token 面板渲染 22 根直方柱与 Token 表行。
- 生成代码双向联动实测：在生成的代码上点击 `h1` 文本，AST 检查器选中节点从 `n0.0 · #documentType` 变为 `n0.1.2.1.1 · <h1>`，面包屑同步为 `html › body › div #app.box › h1`；往返校验徽标「✓ 往返一致」。

## 两个真实语料库全量只读压测（2026-12-27）

语料目录（全程严格只读，测试前后对全部文件含二进制与 `.git` 元数据做 SHA-256 快照比对）：
- `C:/Users/QBZ95/Desktop/tools/codes/teacher-toolbox`：277 个文件（5.8MB），其中源码文本 56 个（37 HTML / 3 CSS / 8 JS / 8 JSON）。
- `C:/Users/QBZ95/Desktop/tools/codes/student-number-picker`：8,908 个文件（1.56GB），其中源码文本 4,952 个（106 HTML / 103 CSS / 4,173 JS / 570 JSON）。

可复用脚本：`node --import tsx scripts/checks/check-code-kernels-corpus.ts`（另有原 `scripts/checks/check-html-corpus.ts`）。

### 压测发现并修复的两个底层 Bug

1. **Rust `maxTokens` 下限不一致**：`code_lexer.rs` 原先 `max_tokens.max(1000)` 强制最小 1000，导致传 `maxTokens=500` 时原生输出 1000 个 token、TS 回退输出 500 个。已改为 `.max(1)`，并重编译部署 `rust-core.node`（0.5.0）。
2. **TS 回退进制字面量前缀下标笔误**：`fallback-lexer.ts` 写成了 `'xXbBoO'.includes(this.source[j])`（此时 `j === i` 指向 `'0'`），导致进制分支从不执行，`0o777` 被切成数字 `0` + 变量 `o777`。已改为 `this.source[j + 1]`。两个 Bug 均由真实语料（`element-plus.index.full.js`、`fs-extra` 等）触发并验证修复。

### 压测结果（修复后全部通过，0 失败）

| 指标 | teacher-toolbox | student-number-picker |
| --- | --- | --- |
| 文本源码总数 / 总 Token 数 | 56 / 760,130 | 4,952 / 13,787,726 |
| 原生 `codeTokenize` vs TS 回退逐元素一致 | 56 / 56（7 组 TypedArray 全等） | 4,951 / 4,951 一致（另 1 个 >2.5MB 非 HTML 打包 JS 单独校验原生区间合法性通过） |
| `maxTokens=500` 最大 10 个文件截断一致性 | 10 / 10 | 10 / 10 |
| C++ `emitHtmlAst` vs TS 回退（代码+映射） | 37 / 37 pretty、37 / 37 minify | 106 / 106 pretty、103 / 103 minify（3 个 >1.5MB HTML 未跑 minify 对比） |
| C++ 生成码经 parse5 重解析元素指纹一致 | 37 / 37 | 106 / 106 |
| C++ `emitTokens`（mode 0/2）vs TS 回退 | 54 / 54 | 4,870 / 4,870 |
| 三层编排内核（Rust/C++ 原生层 + parse5/Acorn/PostCSS 交叉校验） | 56 个抽样全部原生层命中、大纲区间合法 | 303 个抽样全部原生层命中、大纲区间合法 |
| 语料 SHA-256 前后比对 | 与另一语料合计 9,185 个文件：**0 修改 / 0 新增 / 0 删除** | 同左 |

补充边界验证：0KB 空 HTML、纯空白、CRLF、emoji（UTF-16 代理对）输入的行首偏移与 Token 输出原生与 TS 完全一致。原 `check-html-corpus.ts`：143 个 HTML 共 50.4MB、68,042 AST 节点，往返 143/143、精确编辑 110 处全部成功。

### Electron 40.8.5 真机语料导入与界面验证

- 原生层加载：`rust-core=0.5.0`、`cpp-render=0.4.0` 均 `loaded: true`。
- 渲染进程 IPC 对 2.2MB `element-plus.index.full.js`（448,153 tokens / 63,245 行 / 大纲 4,000 项）调用 `codeTokenize`：返回原生层列表 `['rust-core=0.5.0','cpp-render=0.4.0']`、TypedArray `Uint32Array`、Acorn `strictJsAst: true`，含跨进程传输总耗时约 955ms。
- 通过真实 `<input data-ast-file-input>`（CDP `DOM.setFileInputFiles`）混合导入两个语料库的 4 个 HTML（含中文文件名 `抽学号5.9.6.html`、`add.html`）：全部正常高亮（`tk-tag` 计算色 `rgb(128,0,0)`）、AST 树渲染（175/203/54/56 行）、Minimap 画布存在、虚拟滚动固定只渲染 37 行可见 DOM；`smart_class_division/index.html`（162KB / 3,505 行）点击折叠箭头后显示「3501 行已折叠（共 654 个可折叠区域）」。
- 底部面板：Token 流直方图 22 根柱条、Token 表 240 行；三层交叉校验面板显示 Rust 17,935 tokens（词法 2.24ms）、C++ 351 tags、Node/V8 parse5 281 元素（原生层徽章全部命中）。
- 生成代码双向联动：C++ `cpp-codegen` 生成 5.7ms、校验 15.2ms，徽标「✓ 往返一致（元素 281→281）」，873 个节点映射；在 `抽学号5.9.6.html` 的生成代码里点击 `style` 标签 token，检查器从 `<body>` 切换为 `n0.1.0.15 · <style>`，面包屑同步为 `<html> › <head> › <style>`。大纲侧边栏（Activity Bar `outline`）渲染 22 个标签符号节点。
- 14.9MB `LICENSES.chromium.html` 真实文件导入：Rust 4,408 节点、C++ 4,408 标签、parse5 11,572 节点（1,781ms）三层一致；端到端界面可用约 8.6s；默认与开启「完整源码」后虚拟滚动均只渲染 37 行 DOM；画布块抽取自动限制在 240 个的护栏正常生效。测试前后再次对 9,185 个文件做 SHA-256 比对，仍为 0 修改/新增/删除。

## dumps 语料库、全量文件夹导入与 HTML 错误诊断（2026-12-27）

### 语料与需求范围
- 第三语料库 `C:/Users/QBZ95/Desktop/tools/dumps`：3,783 个文件共 636.1MB（55 个 `.html`、1,247 CSS、939 PNG、241 个 `.下载`、611 个无扩展名文件），多为浏览器 DOM 快照与网页另存（`xxx.html` + `xxx_files/` 伴随目录，含中文与特殊符号文件名），最大 HTML `assets/index1.html` 约 40.17MB（内嵌 541 张 base64 图）。
- 编辑器「第三方 HTML / AST 编辑器」支持三种文件夹导入方式：系统目录选择框（桌面 IPC `dialog.showOpenDialog`）、输入绝对路径按路径导入、网页 `webkitdirectory` 选择。默认全包含 `.git`、`node_modules` 及其他 `.` 开头目录/文件，界面提供 3 个独立勾选框控制剪枝。
- 对畸形/错误 HTML 在保持 parse5 容错 AST 可用前提下明确指出错误：parse5 61 个 tokenizer 错误码全量中文词典 + Rust `tagPairs`/`unmatched` 补充树构建级错误（未闭合标签 `unclosed-tag`、多余闭合标签 `unexpected-closing-tag`），豁免 14 个 void 标签、HTML5 可选闭合标签（`p/li/td/...`）与 `/>` 自闭合，并跳过 `<script>` 内伪标签。行内错误波浪线、行底色、`title` 中文说明、状态栏 `✗ N / ⚠ M` 徽章、「问题」底部面板（过滤、中文原因、行列号、点击跳行选中）一应俱全。

### 本轮压测发现并修复的两个关键底层 Bug
1. **HTML 正文裸 `&` 导致原生与 TS 词法器死循环（严重）**：Rust `code_lexer.rs` 与 TS `fallback-lexer.ts` 的文本实体扫描在遇到非合法 `&...;` 的裸 `&`（如 `AT&T`、`版权 & 许可`）时，后续纯文本循环条件 `p != "&"` 立即为假，指针原地不动形成无限循环并持续发射空 token。在编辑器输入一个 `&` 或导入此类 HTML 会卡死主进程。最小复现仅 1 字节 `"&"`。修复：非实体 `&` 落入纯文本分支时强制先推进 1 个字符再合并后续连续非空白非 `&` 字符。修复后 Rust 4/4 单测（含新增 `html_bare_ampersand_never_loops_or_emits_empty_tokens`）与新增双侧逐元素一致性回归测试通过。
2. **`<template>` 子内容在 AST 重发射时整块丢失**：`parse-html-ast.ts` 将 `<template>` 的子树存放在 `templateChildren`（HTMLTemplateElement.content 语义），而 `buildAstEmitDto` 只遍历 `children`，导致 C++/TS 发射出的 `<template></template>` 为空壳，往返元素指纹丢失模板内部全部节点。修复：`AstSourceNodeLike` 增加 `templateChildren` 字段，`buildAstEmitDto` 取 `node.templateChildren || node.children || []` 写入扁平 DTO（C++ 与 TS 发射器共用同一扁平 `parentId` 索引，同时生效）。`dumps` 的 55 个浏览器另存 HTML 此前有 51 个整齐丢失恰好 25 个模板内部元素，修复后往返一致率从 **4/55 提升至 55/55（100%）**。

### 目录导入内核与性能护栏
- 主进程 `directory-importer.ts`（纯 Node 只读）：显式栈 DFS 遍历，三开关分别剪枝 `.git` / `node_modules` / 其余 `.` 前缀项（关闭时不进入子树并累计 `prunedByFilter`）。二进制判定采用扩展名快筛 + 前 8KB NUL/控制字符占比探测（>5% 判二进制），因此能正确导入 `.git/config`/`HEAD`/hooks/`refs` 等文本与无扩展名文本（`LICENSE`）、文本型未知扩展名，跳过 `.git/objects` 压缩对象、`.pack`、图片字体和二进制下载物。单文件上限默认 64MB、总字节预算默认 192MB、文件数默认 15,000（超限计入统计并置 `truncated`）。
- UI 层 `files` 状态保留全部导入文本文件供浏览；画布 AST 块抽取使用有界子集（20 HTML / 60 CSS / 60 JS，单个 ≤1.5MB）调用 `importThirdPartyHtml`，避免数千 JS/CSS 并发跑 PostCSS/Acorn 卡死界面。顶部文件 Tab 在文件数 >60 时收敛为「前 20 个 ∪ 已打开集合」，「文件资源管理器」侧边栏支持分类徽标、`.git`/`npm`/`.`/`H` 徽标、分类过滤 chip、路径搜索与分批加载（每次 500 条）。无 HTML 入口的纯代码/`.git` 目录正常进入全文件浏览模式。

### 实测验证结果
- `dumps` 内核压测（`check-code-kernels-corpus.ts`，前后全量 SHA-256 复核）：1,335 个文本源码中 1,335/1,335 原生与 TS 词法逐元素一致（40MB `index1.html` 原生词法 199ms / 14.66 万 tokens / 诊断 0.2ms）；55/55 `emitHtmlAst` pretty 与 TS 一致、54/54 minify 一致、往返元素指纹 **55/55**；前后 3,783 个文件 SHA-256 **0 修改 / 0 新增 / 0 删除**（再对照最初基线仍 0 修改/新增/删除）。前两个语料库回归压测同样 0 失败、往返 143/143、哈希零变更。
- `readSourceDirectory` 实测 `dumps`：默认 192MB 预算导入 1,161 个文本文件（约 3.05s），命中 192MB 预算护栏并标记 `truncated`、跳过 1,314 个二进制与 1 个 >64MB 文件；放宽预算后导入 2,468 个文本文件（3.62s），跳过二进制 1,314 个。
- 单元测试与静态门：`npx tsc --noEmit` 0 错误；`npm test` **364/364** 通过（新增 HTML 错误诊断 2、目录导入与 IPC 参数白名单 3、路径规范化与有界子集 2、裸 `&` 与 `<template>` 回归 2）；`check:licenses`、`check:dependencies` 通过；`cargo test --release code_lexer` 4/4 通过。
- Electron 40.8.5 CDP 真机验证（16 项断言全部通过、0 未捕获异常，原生层 `rust-core=0.5.0` / `cpp-render=0.4.0` 确认加载）：
  - 含 `.git`（含 `.pack` 二进制）、`node_modules`（92 文件）、`.github`/`.vscode`/`.env`/`.gitignore`、无扩展名 `LICENSE`、中文浏览器另存 HTML + `_files` 的综合工程导入：导入 113 个文本文件（git 9 / node_modules 92 / dot 5），跳过 2 个二进制，`.pack` 未出现；顶部 Tab 收敛为 23 个。
  - Explorer `git`/`node_modules`/`.` 分类过滤准确（含子目录内嵌套 `.git`），点击 `.git/config` 在源码区正常显示内容；取消勾选 `.git`/`node_modules` 重新导入后对应文件数为 0 而 `.env` 保留；无 HTML 的纯代码目录导入 5 个文件正常浏览。
  - 真实 `dumps/target` 按路径导入 834 个文本文件并正常打开入口 HTML。
  - 多类畸形 `broken.html`（交叉嵌套 `<span>`/`<b><i>`、多余闭合 `</span>`/`</i>`/`</section>`、未闭合 `<section>`、重复 `id`、裸 `&`）：AST 正常生成，状态栏徽章 `✗ 5 ⚠ 1`，行内 18 处 `.wb-squiggle-error` 与 4 行错误行底色及中文 tooltip；问题面板展示 `unclosed-tag` / `unexpected-closing-tag` / `duplicate-attribute` 中文说明与 `line:col`，点击第 6 行第 3 列条目后源码区 `.wb-current-line` 精确定位到第 6 行。粘贴畸形 DOM（含 `</pasted>` 多余闭合与未闭合标签）同样给出 `✗ 2` 诊断。

## 三内核执行模式与安装包自带 Node.js / Vite 运行时（2026-12-27）

### 三种内核执行模式（同一安装包全部支持）
统一枚举 `KernelExecutionMode`（`packages/native-bridge/src/code/execution-mode.ts`）：

| 模式 ID | 名称 | 计算位置 | 内核形态 | 引擎标识 |
| --- | --- | --- | --- | --- |
| `desktop-native` | 桌面模式 | 桌面主进程（本机 IPC） | 非 WASM | `rust-core=0.5.0 · cpp-render=0.4.0` |
| `server-client-wasm` | 服务器模式 · 用户处理模式 | 客户端浏览器本地 | WASM | `rust-wasm=0.5.0-wasm · cpp-wasm=0.4.0-wasm` |
| `server-server-native` | 服务器模式 · 服务器处理模式 | 服务器进程 | 非 WASM（原生 `.node`） | `rust-core=0.5.0 · cpp-render=0.4.0 · server-native-non-wasm` |

- **WASM 内核零第三方绑定开销**：Rust `wasm32-unknown-unknown` 通过手写 `extern "C"` 导出 `rust_code_tokenize` / `rust_html_ast_index` 与线性内存分配函数（`native/rust-core/src/wasm_ffi.rs`），不使用 wasm-bindgen/serde；词法输出为 128 字节头 + 7 个 u32 数组的小端二进制帧。裸 `wasm32` 下 `Instant::now()` 会 panic，改由 JS 注入 `web3d_env.web3d_now_ms` 计时。C++ 侧（`native/cpp-render/src/wasm_exports.cc`）用 Emscripten `-s STANDALONE_WASM` 编译，导出 `cpp_emit_html_ast` / `cpp_emit_tokens` / `cpp_apply_patches` / `cpp_html_tag_scan`。构建命令 `npm run native:build:wasm`（`scripts/native/build-wasm.mjs`）。
- **WASM 运行时与浏览器入口**：`packages/native-bridge/src/wasm/runtime.ts` 提供平台无关 `createWasmRuntime` 与浏览器 `getBrowserWasmRuntime`，经包导出子路径 `@web3d/native-bridge/wasm` 暴露（避免浏览器打包根入口的 `node:fs`）。WASM 文件随安装包进入 `resources/native/wasm/`（同时 `git add -f` 提交二进制供不开工具链环境直接测试）。
- **非 WASM 服务器内核 HTTP 服务**：`packages/desktop-shell/src/server/kernel-http-server.ts` 用纯 `node:http` 实现：
  - `POST /api/kernel/tokenize|generate|reemit`：调用服务器进程的非 WASM `.node` 原生内核计算；`Uint32Array` 必须显式 `Array.from` 转成普通数组再 JSON 序列化（否则 JSON 变成对象导致客户端空数组）；响应头 `X-Web3D-Compute-Target: server-native-non-wasm`。
  - `GET /api/kernel/health`、`GET /wasm/*.wasm`（供 WASM 拉取）与前端静态资源托管（SPA fallback、`application/wasm` MIME、`safeJoinInside` 路径穿越防护、CORS `*`）。
- **同一安装包内嵌与独立服务器**：
  - 普通桌面启动自动内嵌 `127.0.0.1:0` 非 WASM 内核 HTTP 服务器，URL 经 `bridge.kernelServerUrl` 暴露给前端。
  - 打包后的同一个 `Web3D Studio.exe` 加 `--server [--port=...] [--host=...]`（或 `WEB3D_SERVER_MODE=1`）即为独立服务器进程：跳过单实例锁、不创建窗口，托管前端与内核 API 供外部浏览器访问。
- **前端调度与状态严谨性**：`code-intel-client.ts` 按 `getKernelModeState().mode` 分流，上层 AST/parse5 诊断与高亮组装三端共用，WASM/服务器失败回退 TS 并在 `nativeLayers` 注明原因；`KernelModeBar.tsx` 提供模式选择器、WASM/原生徽章、服务器地址输入与「测试连接」按钮，浏览器下禁用桌面原生选项。`HtmlAstEditor` / `CodeWorkspace` 记录每次 `intel` 计算对应的 `{ mode, source }`（`intelReady`），只有结果确由当前模式与当前源码算出后才把 `data-exec-mode` 置为目标模式并展示 token 计数，消除切换过渡态旧结果冒充新模式的误导。
- **纯浏览器默认模式**：浏览器访问服务器时默认 `server-client-wasm`（用户处理 WASM，源码不发送服务器），可切换 `server-server-native`（服务器处理非 WASM）；`desktop-native` 在纯浏览器下禁用。

### 安装包自带独立 Node.js 运行时与 Vite 工具链
- **目录布局与 electron-builder 陷阱**：`scripts/build/build-node-runtime.mjs` 把 `vite`、`@vitejs/plugin-react`、`@vitejs/plugin-vue`、`esbuild`、`rollup`、`postcss`、`typescript`、`react`、`react-dom`、`vue` 等 81 个依赖闭包包放到 `packages/desktop-shell/runtime/lib/node_modules`，同时把官方 Node v22.14.0 `node.exe`（约 79.5MB，来自 npmmirror 官方镜像 zip，附同版本 `LICENSE`）放到 `runtime/node/win32-x64/node.exe`。
  - **关键原因**：electron-builder 的 `util/filter.js` 硬编码排除 `from` 根目录下的 `node_modules`（`if (relative === "node_modules") return false`），嵌套目录 `lib/node_modules` 不受影响；而独立 `node.exe` 的原生 ESM/CJS 解析器要求父级目录名恰好是 `node_modules`（此前用 `runtime/modules` 导致 `import 'rollup'` 报 `ERR_MODULE_NOT_FOUND`）。
- **独立 node.exe 子进程执行 Vite**：`vite-runtime.ts` 的 `compileGeneratedProject` 通过 `resolveNodeBinary` 定位内置 `node.exe`（缺失时回退当前进程并处理 `ELECTRON_RUN_AS_NODE`），以子进程运行 `runtime/vite-worker.cjs`（源码 `src/main/vite-worker.cjs`），Worker 内 `import()` 加载 `lib/node_modules` 下的 Vite 与框架插件执行 `vite.build`。结果返回 `nodeRuntime: { binary, execPath, version, standalone, viteVersion, pid }`；`CodeWorkspace` 编译状态与底部状态栏显示「内置 Node v22.14.0（独立运行时）」并带 `data-node-standalone` 属性。
- **打包保障**：`scripts/desktop/package-installer.mjs` 在打包前校验 `node.exe` / Vite / `vite-worker.cjs` 存在（缺失自动执行 `build-node-runtime.mjs`）；支持 `WEB3D_PACKAGE_OUTPUT_DIR` 指定全新输出目录避开 safe-delete 拦截。

### 验证记录
- 质量门：`npx tsc --noEmit` 0 错误；`npm test` **368/368** 通过（含新增 `wasm-runtime.test.ts` 原生 vs WASM 逐元素一致、`kernel-http-server.test.ts` HTTP 原生非 WASM 接口、`kernel-modes.test.ts` 三模式客户端路由）；`check:licenses`、`check:dependencies` 通过。
- NSIS 安装包 `Web3D-Studio-Setup-0.1.0.exe`（144.1 MB）完整 E2E **9/9 通过、0 失败、0 未捕获异常**：
  1. 安装包产物同时含 `.node`、`.wasm`、独立 `node.exe`、Node LICENSE 与完整 Vite 工具链；
  2. 包内 `node.exe -v` 独立运行输出 `v22.14.0`；
  3. win-unpacked 内「内嵌 Vite 编译」由独立 `node.exe` 完成（`standalone=true`，约 2.0s）；
  4. 桌面安装包三种模式切换实时生效，token 计数一致（35），引擎标识分别为 `rust-core/cpp-render`、`rust-wasm/cpp-wasm`、`server-native-non-wasm`，内嵌服务器测试连接成功；
  5. 打包 exe `--server` 独立服务器健康检查通过；
  6. Chrome 纯浏览器访问服务器时无桌面 bridge、禁用桌面模式，默认 WASM 模式与服务器非 WASM 模式正确切换；
  7. NSIS `Setup.exe` 以静默参数 `/S /D=...` 真实安装成功，安装目录文件齐全；
  8. 已安装 NSIS 实例 Vite 编译由内置独立 `node.exe` 完成（`standalone=true`）；
  9. 已安装 NSIS 实例三种内核模式切换同样全部通过。

## 跨平台 Node.js/Vite 运行时嵌入与三端 Release 发行（2026-12-27）

- **按目标 OS/CPU 嵌入官方独立 Node 与 Vite 原生模块**：`scripts/build/build-node-runtime.mjs` 支持 `--platform=win32|darwin|linux`、`--arch=x64|arm64` 与 `--node-version`：
  - 下载官方 Node 发行包（win 为 `win-x64.zip` 内 `node.exe`、linux 为 `linux-x64.tar.xz` 内 `bin/node`、darwin 为 `darwin-*.tar.gz` 内 `bin/node`）与同版本 `LICENSE`，写入 `runtime/node/<platform>-<arch>/` 并赋 `0755`；CI（`GITHUB_ACTIONS=true`）优先从 `nodejs.org/dist` 下载，本地优先 npmmirror 镜像，失败自动切换备用源。同时把 `runtime/node` 下非目标平台的目录 rename 到系统临时目录，保证**每个安装包只带自己平台的 Node 二进制**（不会混带三个系统共 300MB 的二进制）。
  - **Vite 原生二进制跨平台匹配**：`esbuild` 与 `rollup` 各自依赖平台专属的 `@esbuild/<os>-<arch>` 与 `@rollup/rollup-<os>-<arch>-<abi>`（win 为 `msvc`、linux 为 `gnu`、darwin 无 ABI 后缀）。脚本收集纯 JS 闭包时先排除所有平台原生包，再按目标平台从本地 `node_modules` 复制（缺失时从 npm registry 下载 tarball 解包），保证 Linux/mac 包内嵌的是 ELF / Mach-O 原生二进制而非 Windows `.exe`。
- **三端打包格式（`electron-builder.yml` + `package-installer.mjs`）**：
  - Windows：`nsis`（`Web3D-Studio-Setup-<ver>-win-<arch>.exe` 安装版）+ `zip`（`Web3D-Studio-Green-<ver>-win-<arch>.zip` 绿色版，解压直接运行 `Web3D Studio.exe`）。
  - Linux：`deb` + `rpm`（安装包）+ `AppImage` + `tar.gz`（绿色版，解压运行 `web3d-studio`）。
  - macOS：`dmg`（安装镜像）+ `zip`（绿色版 `.app`），同时支持 Apple Silicon `arm64`（`macos-latest` runner）与 Intel `x64`（`macos-15-intel` runner，官方 Intel 标签支持至 2027-08）。mac 默认 `identity: null` 不签名构建，文档说明右键打开或 `xattr -cr`。
  - `package-installer.mjs` 支持 `--platform/--arch/--targets` 参数，打包后按目标扩展名校验产物齐全、检查大小并输出 `SHA256SUMS-<platform>-<arch>.txt`；移除写死的 `electronDist: node_modules/electron/dist`，改由 electron-builder 按目标 OS/arch 拉取匹配的 Electron 发行包。
- **权限保障（`packages/desktop-shell/scripts/after-pack.cjs`）**：非 Windows 目标打包后自动将 `resources/runtime/node/*/node`、`@esbuild/*/bin/esbuild` 及原生 `.node` 设置为 `0755`，防止解压或安装后因可执行权限缺失无法启动。
- **GitHub Release 流水线（`.github/workflows/release.yml`）**：此前 Release 从未运行是因为仓库没有推过 `v*` tag 或手动触发，且旧配置只打 win NSIS。现改为：
  1. `quality` job 先在 `windows-latest` 跑 licenses/deps/tsc/npm test 全量质量门；
  2. `build` 矩阵 4 个原生 runner（`windows-latest`、`ubuntu-latest`、`macos-latest`、`macos-15-intel`）各自编译本平台 `.node` 并打出全部安装版与绿色版，`fail-fast: false` 避免单台 macOS 排队超时取消其他平台（GitHub macOS arm64 高峰排队超过 15 分钟会触发 `not acquired by Runner` 自动取消）；
  3. `publish` job 下载全部 `packages-*` artifacts，先按文件名模式核对 win/linux/mac 安装版与绿色版齐全，再通过 `softprops/action-gh-release@v2` 统一创建一个 GitHub Release 上传全部附件。触发方式：`push` 标签 `v*` 或 `workflow_dispatch`（可传 `tag_name`）。
