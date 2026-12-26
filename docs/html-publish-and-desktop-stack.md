# HTML 发布体系与桌面技术栈选型（ADR）

日期：2026-12-26
状态：HTML 发布 v1 已落地；**3D HTML 真 WebGL 舞台已落地**（单文件内联 / 多文件 vendor，桌面壳编辑器已接入导出），实测见 `docs/desktop-native-architecture.md` 第 7 节
说明：第 3 节的 Tauri / Go 建议已被 `docs/desktop-native-architecture.md`（Electron + Node.js + Rust + C++）取代

## 1. 背景

编辑器定位是桌面软件，**桌面壳固定为 Electron**（见 `docs/desktop-native-architecture.md`）。同一套 TS 编辑内核保持宿主无关，面向：

- Electron 桌面壳（NSIS 安装包，file:// 加载；Node.js 主进程编排）
- 纯浏览器访问（同一套纯 TS 内核 + WebGL/WASM）
- 可离线运行的「HTML 成品」交付：交互式 HTML → 3D HTML → 多页 HTML（单文件或多文件）

## 2. HTML 发布体系（已实现，`packages/project-codegen/src/publish/`）

层级自动判定（`resolveHtmlPublishTier`）：

| 层级 | 判定条件 | 用途 |
|---|---|---|
| `interactive` | 单页、无 scene3d 块 | 交互式 HTML（文本 / 图形条 / 公式 / 状态机文本 / 按钮） |
| `three` | 单页、含 scene3d 块 | 3D HTML（scene3d 块为真实 WebGL 舞台 iframe，见下「二阶段已落地」） |
| `multipage` | 页面数 > 1 | 多页 HTML（可含 3D 演示块） |

逻辑预设（`HTML_LOGIC_PRESETS`）：

| 预设 | 说明 |
|---|---|
| `ppt` | 一页一屏；方向键 / 空格 / 按钮 / 触屏左右滑动翻页，底部进度点；多页默认预设 |
| `scroll` | 一页一屏纵向滚动吸附（`scroll-snap-type: y mandatory`），滚轮 / 触摸 / 导航点切换 |
| `plain` | 不注入脚本，页面顺序平铺；单页默认预设，适合 iframe、打印 |

输出格式：

- `single-file`：`index.html` 单文件，内联样式与翻页脚本，双击即可离线运行
- `multi-file`：`index.html`（第 1 页）+ `pages/NN-<slug>.html` + `assets/style.css` + `assets/publish.js`；页面之间是普通 `<a href>` 链接，**脱离 JS 也能翻页**，箭头键与触屏滑动为渐进增强

约束：

- 所有用户文本经 `escapeHtml` 转义（`renderPublishPage` 复用 `renderBlocksHtml`）
- 样式复用 `buildStyles('document')`，成品保持浅色纸张 + 幻灯片版式
- 纯函数、无运行期依赖注入；`publishHtml(project, options)` 返回 `{ tier, format, preset, entry, pageCount, files, totalBytes }`
- 后续接入点：`TopBar` 增加「导出 HTML」菜单（层级 / 预设 / 单文件或多文件），下载单 HTML 或 ZIP（`buildZip` 已具备）

### 二阶段已落地：3D HTML 真 WebGL 舞台（2026-12-26）

产物形态：`scene3d` 块输出真正的 WebGL 舞台 iframe（`div.blk-scene3d.blk-scene3d-live[data-scene-stage] > iframe[data-scene-frame][loading=lazy]`），而不是静态立方体占位；未传 `options.sceneStage` 时仍回退旧 `.blk-cube` 占位。

1. **场景代码**：编辑器 `prepareSceneStage(project)` 用 `compileScene(project.scene)` 生成 TS 源码，再经 `compileGeneratedCode`（esbuild-wasm）转成浏览器 ESM；随后按 `sceneStageVendorAssets(project)` 逐个读取运行时资源（桌面壳走白名单 IPC `readVendorAsset`，浏览器回退 `fetch('./vendor/<name>')`——`file://` 下 `fetch` 会被 CORS 拦，所以桌面壳必须有 IPC）。
2. **运行时映射**（`sceneStageImports` / `sceneStageVendorAssets`，仅当项目含 scene3d 块时返回）：
   - three：`three → three.mjs`、`three/addons/controls/OrbitControls.js → three.mjs`；场景用到物理（`sceneUsesPhysics`）再加载 `rapier.mjs` 并映射 `@dimforge/rapier3d-compat → rapier.mjs`。
   - babylon：`@babylonjs/core → babylon.mjs`；物理时 `@babylonjs/havok → havok.mjs`，且把场景代码里的 `./vendor/havok.wasm` 替换为 `data:application/wasm;base64,…`（单文件与多文件都无需额外 wasm 请求）。
3. **单文件**：每个 vendor 资源内联为 `<script type="application/json" data-pub-vendor="<asset>">…</script>`，再加 `<script type="application/json" data-pub-scene>{"mode":"inline","code":…,"imports":…}</script>` 与内联的 `SCENE_STAGE_SCRIPT`。舞台脚本读取 vendor JSON → `new Blob` → `URL.createObjectURL` → 动态生成 `<script type="importmap">` 写入 iframe `srcdoc`；`</script` 在代码中统一转义为 `<\/script`，JSON 中 `<` 转义为 `\u003c` 防注入。
4. **多文件**：产出 `assets/scene.js`（即 `SCENE_STAGE_SCRIPT`）+ `vendor/<asset>`（各一份共享）；只在含 scene3d 块的页面注入 `<script type="application/json" data-pub-scene>{"mode":"files","base":"./"|"../",…}</script>` 与 `<script src="…assets/scene.js">`，iframe 通过 `<base href>` 解析 `./vendor/*.mjs`。
5. **懒挂载**：舞台脚本用 `IntersectionObserver`（`rootMargin: 160px`）在 `[data-scene-stage]` 进入视口时才给 iframe 挂 `srcdoc`（`data-scene-mounted="1"`）；没有 IntersectionObserver 时立即挂载。
6. **发布入口校验**：`publishHtml(project, { sceneStage, vendor })` 要求 `sceneStage.code.trim()` 非空、`sceneStageVendorAssets(project)` 全部在 `vendor` 中，缺一抛错并列出缺失资源；`HtmlPublishResult.liveScene` 标记该产物是否带真实舞台。
7. **编辑器接入**：`planHtmlExportLive(project, choice, adapters)` 在无 scene3d 块时等同于同步 `planHtmlExport`，有舞台时先准备场景与 vendor 再发布；单文件写入 `<stem>.html`，多文件打包 `<stem>-html.zip`。`ExportPanel` 文案说明 3D 块按真实舞台导出。
8. **实测（Electron 40.8.5，编辑器点击「生成并下载」）**：单文件 `web3d-project.html` 5,189,213 字节（含 `three.mjs` + `rapier.mjs` 内联与 `blk-scene3d-live`）；多文件 ZIP 5,168,325 字节（含 `index.html` / `assets/scene.js` / `vendor/three.mjs` / `vendor/rapier.mjs`）；iframe 内 `WebGL 2.0 (OpenGL ES 3.0 Chromium)`、`three.js r188`、`glError=0`。
9. **仍是静态的边界**：PDF 导出走 `planPdfExport`（plain 源、无脚本），3D 演示块在 PDF 中仍为静态立方体占位；后续如需 PDF 展示首帧，可在导出前用舞台截图替换占位。

## 3. 编辑器后端语言（已由新 ADR 取代）

本节原比较了 Tauri 2、Go、Rust、C++ 并建议原生层用 Rust、Tauri 作替代壳、Go 做 sidecar。**最终决策已变更**，见 `desktop-native-architecture.md`：

- 桌面壳固定 Electron（Node.js 系），不采用 Tauri（WebView 兼容性不可控）。
- 原生层采用 **Rust + C++** 组合：Rust 做计算/IO 扩展，C++ 做渲染热路径与原生库绑定；页面渲染介入走 Electron 内嵌的 Chromium/Skia（离屏 `printToPDF` / `capturePage`）。
- **不采用 Go**。
