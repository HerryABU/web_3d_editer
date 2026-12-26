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
