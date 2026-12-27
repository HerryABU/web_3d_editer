# HTML 发布体系与桌面技术栈选型（ADR）

日期：2026-12-26
状态：HTML 发布 v1 已落地；**3D HTML 真 WebGL 舞台已落地**（单文件内联 / 多文件 vendor，桌面壳编辑器已接入导出）；**PPT 放映模式（演示级交互 HTML）已落地**，实测见 `docs/desktop-native-architecture.md` 第 7 节与本文「PPT 放映模式」小节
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
| `ppt` | 一页一屏的**演示放映**：方向键 / 空格 / 滚轮 / 按钮 / 触屏翻页，F / F5 全屏放映，O 幻灯片总览，? 快捷键帮助，B / W 黑屏白屏，顶部进度条、翻页转场与 `#页码` 深链；多页默认预设（详见下节） |
| `scroll` | 一页一屏纵向滚动吸附（`scroll-snap-type: y mandatory`），滚轮 / 触摸 / 导航点切换 |
| `plain` | 不注入脚本，页面顺序平铺；单页默认预设，适合 iframe、打印 |

输出格式：

- `single-file`：`index.html` 单文件，内联样式与翻页脚本，双击即可离线运行
- `multi-file`：`index.html`（第 1 页）+ `pages/NN-<slug>.html` + `assets/style.css` + `assets/publish.js`；页面之间是普通 `<a href>` 链接，**脱离 JS 也能翻页**，箭头键、触屏滑动、F 键 / 「⛶ 放映」按钮全屏为渐进增强；每页顶部带静态进度条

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

### PPT 放映模式：像 PPT 一样的演示交互式 HTML（2026-12-26 落地）

产物仍是纯离线单文件（或脱 JS 可用的多文件），不引入任何外部依赖；`ppt` 预设把「演示放映」做成默认体验，多页项目在编辑器导出面板选「自动」即落到 `ppt`。

**放映交互（`ppt` + single-file + 多页，`PPT_SCRIPT` 拆分在 `publish/presentation/`）**

1. **全屏放映**：`requestFullscreen`，F / F5（从第 1 页开始）/ Shift+F5（从当前页开始）开始，F / Esc 退出；浏览器不支持或拒绝全屏时退化为页面内放映（`body.pub-presenting`）。放映中 2.4 秒无操作自动加 `pub-idle` 隐藏控制条与鼠标指针，移动 / 点击 / 按键即唤醒（`ppt-fullscreen.ts`）。
2. **翻页**：← / → / ↑ / ↓ / 空格 / Enter / PageUp / PageDown / Backspace（上一页）/ Home / End；控制条按钮与进度点、页内 `data-action`（next / prev / restart / jump）通过点击委托共用一套 `show()`；焦点在页内按钮 / 链接上时空格与回车交给原生激活，不重复翻页。
3. **滚轮与触屏**：单屏一页时滚轮按 48px 阈值 + 480ms 防连翻锁翻页（页面内容纵向溢出时让位给正常滚动）；触屏左右 48px / 上下 56px 滑动翻页。
4. **进度条与读屏**：顶部固定渐变进度条（静态初值 = 1/N，翻页时按 `(index+1)/total` 更新）；`aria-live="polite"` 区域播报「第 N 页，共 M 页：标题」。
5. **幻灯片总览（O / 控制条「▦ 总览」）**：首次打开时按页克隆 `.pub-sheet` 生成 240×160 缩略卡片（固定 960×640 以 `scale(0.25)` 缩放）；**真实 3D 舞台替换为「3D 演示 · 放映时渲染」占位**，总览里不重复挂载 WebGL iframe；克隆层 `pointer-events: none` 且点击委托避开 `[data-pub-overview]`，不会误触页内按钮。支持方向键切换并高亮当前卡片、点击卡片跳转并关闭、Enter / 空格 / Esc / 关闭按钮 / 遮罩点击关闭，键盘焦点在打开时落在当前页卡片（`ppt-overview.ts`）。
6. **快捷键帮助（? / H / 控制条「?」）**：静态 `.pub-help[data-pub-help]` 浮层列出全部快捷键，Esc 或点击遮罩 / 「知道了」关闭；帮助打开期间翻页键冻结（`presentation-markup.ts` + `ppt-keys.ts`）。
7. **黑屏 / 白屏（B / W）**：全屏 `.pub-blank` 覆盖层（黑 `#000` / 白 `#fff`），与 PPT 一致：B 黑、W 白、黑↔白可互切，任意键（不翻页）或点击恢复；再次按同色键关闭（`ppt-blank.ts`）。
8. **翻页转场**：`HtmlPublishOptions.transition: 'slide' | 'fade' | 'zoom' | 'none'`（模板默认 `slide`，非法值回退 `slide`）；通过 `data-pub-enter`（next / prev / fade / zoom / none）+ `.pub-sheet` CSS 动画实现方向感知入场，`@media (prefers-reduced-motion: reduce)` 全部关闭；结果对象在生效时返回 `result.transition`。编辑器导出面板新增「翻页转场」下拉（`HTML_PPT_TRANSITIONS` 目录），仅单文件 + 生效预设为 `ppt` 时显示（选 `scroll` 或单页 `auto` 时隐藏，多文件时禁用预设）。
9. **`#页码` 深链**：翻页时 `history.replaceState` 同步 `#N`（1 起，file:// 受限环境自动忽略）；打开 `xxx.html#3` 直接落到第 3 页；`hashchange` 也驱动翻页并沿用方向转场。
10. **打印 / 浏览器另存 PDF**：`PRESENTATION_CSS` 的 `@media print` 覆盖 `.pub-page[hidden] { display: flex !important }` 并隐藏进度条 / 控制条 / 总览 / 帮助 / 黑白屏，所以浏览器直接打印单文件 PPT 成品也能逐页输出全部幻灯片（区别于桌面壳 `planPdfExport` 的 plain 打印源）。
11. **多文件放映增强**：每页注入静态进度条；页脚新增「⛶ 放映」按钮，`MULTI_FILE_SCRIPT` 支持 F 键全屏（全屏失败退化为 `pub-presenting`）；链接翻页、方向键与触屏滑动保持不变。

**模块划分（`packages/project-codegen/src/publish/`）**

| 文件 | 职责 |
|---|---|
| `presentation/presentation-css.ts` | 进度条、控件自动隐藏、转场关键帧、黑白屏、总览、帮助浮层、打印样式 |
| `presentation/presentation-markup.ts` | 进度条 / 滚动翻页栏 / PPT 控制栏 / 快捷键浮层 HTML 构造（用户文本均转义） |
| `presentation/ppt-core.ts` | 状态、`show()` 翻页、转场与深链同步、进度 / 读屏播报、点击委托 |
| `presentation/ppt-overview.ts` | 总览构建（克隆 + 3D 占位）与开关 |
| `presentation/ppt-fullscreen.ts` | 全屏 API 封装、`pub-presenting` 状态、空闲自动隐藏 |
| `presentation/ppt-blank.ts` | 黑 / 白屏 |
| `presentation/ppt-keys.ts` | 键盘 / 滚轮 / 触屏、帮助与初始化入口 |
| `presentation/ppt-script.ts` | 按序拼进同一 IIFE 导出 `PPT_SCRIPT`（5 个片段共享闭包，各文件单一职责） |
| `scripts.ts` | 仅保留 `SCROLL_SCRIPT` 与增强后的 `MULTI_FILE_SCRIPT` |

**实测（Electron 40.8.5，单独原型 + 编辑器界面导出）**

- 放映成品原型（4 页 deck）在真实 Chromium 中 57 项检查全部通过：方向键 / 空格 / PageUp/Down / Home/End 翻页与 `pub-in-next` / `pub-in-prev` 动画、页内按钮与进度点、滚轮与防连翻锁、`#1`–`#4` 深链与 `hashchange`、总览（4 卡片、240×160、`matrix(0.25)`、克隆按钮 `pointer-events: none` 且命中测试落在卡片上、无 iframe 克隆、方向键切换、点击跳转）、帮助（开关 / 方向键冻结）、黑白屏（B/W 切换与任意键 / 点击恢复）、fade / zoom / none 转场、真实全屏 `requestFullscreen`（F5 从首页、Shift+F5 从当前页、2.4s 后 `pub-idle`、移动唤醒、再按退出）、`printToPDF` 4 页 132,845 B `%PDF-1.4`、多文件每页进度条 + 全屏按钮 + 链接翻页（`index.html` ↔ `pages/02-page.html`）。
- 编辑器端到端（真实重建后的 `editor-shell/dist` + `preload.cjs` + 主进程 IPC）：新建第 2 页后导出面板自动判定「多页 HTML」并出现「翻页转场」下拉（slide / fade / zoom / none，选 `scroll` 时隐藏、`auto` 恢复）；选「淡入」导出单文件 `web3d-project.html` 45,429 B（2 页、1 页 `hidden`、`pub-transition-fade`、控制条 / 进度条 / 总览 / 帮助 / 黑白屏 / 读屏元素齐全，日志「预设 PPT 翻页 · 转场 淡入」）；切多文件后转场下拉隐藏、预设置灰，导出 `web3d-project-html.zip` 28,855 B（含 `data-pub-fullscreen`、进度条与 `assets/publish.js` 的 `requestFullscreen`）。
- 质量门：`tsc --noEmit` 0；`npm test` **261/261**（新增 `publish-presentation.test.ts` 5 项 + 编辑器 `html-export` 转场用例）；`check:licenses` 25 项通过；`check:dependencies` 通过。

**边界**：`ppt` 预设只在单文件 + 多页时启用放映脚本；单页项目默认 `plain`（选 `ppt` 也按无翻页单页输出，不注入控件）；`transition` 对 `scroll` / `plain` / 多文件不生效；未做自动播放计时与演讲者备注窗口。

## 3. 编辑器后端语言（已由新 ADR 取代）

本节原比较了 Tauri 2、Go、Rust、C++ 并建议原生层用 Rust、Tauri 作替代壳、Go 做 sidecar。**最终决策已变更**，见 `desktop-native-architecture.md`：

- 桌面壳固定 Electron（Node.js 系），不采用 Tauri（WebView 兼容性不可控）。
- 原生层采用 **Rust + C++** 组合：Rust 做计算/IO 扩展，C++ 做渲染热路径与原生库绑定；页面渲染介入走 Electron 内嵌的 Chromium/Skia（离屏 `printToPDF` / `capturePage`）。
- **不采用 Go**。

## 4. GeoGebra `.ggb` 互操作

编辑器顶栏「加载」同时支持 `.web3d.json` 与 `.ggb`（ZIP 魔数 / 扩展名分流），新增「导出 GGB」把 3D 场景球体 / 盒体 / 变量滑动条 / 页面文本写为标准 GeoGebra 构造。纯逻辑在 `@web3d/ggb-format`（`packages/ggb-format`），编辑器接线在 `packages/editor-shell/src/app/ggb-io.ts`；格式、映射表、实测与边界见 `docs/ggb-interop.md`。

## 5. 16:9 自由画布（PPT 式排版）

空白页与新增页默认采用固定 1280×720（16:9）自由画布，文本框 / 图形条 / 公式 / 3D 演示块可自由拖动、8 向缩放、吸附对齐与键盘微调；发布 HTML（单文件 / 多文件）与 PDF 按百分比坐标等比还原，详见 `docs/ppt-free-canvas.md`。

## 6. Office 选项卡、AI 生成与内嵌 Node.js + Vite 运行时

主页收敛为标题栏 + 9 个选项卡 + 缩略图条 + 空白 16:9 画布；全部 JS 功能集中到选项卡，蓝图与 AI 生成按需抽屉打开。AI 生成将「用户提示词 / 系统提示词 / 系统功能文档」三部分整体转发，并可调用桌面壳内嵌 Node.js + Vite 运行时编译生成的 React / Vue 项目。详见 `docs/office-ribbon-and-ai.md`。

## 7. 原始源码 / Vite 编译产物双视图与 PPT 式控件

用户编辑的纯原始代码保存在 `ProjectDocument.sourceFiles`，Vite 编译产物按需由内嵌运行时生成，两者在「源码与编译」选项卡双栏展示、预览并分别下载；按钮 / 下拉 / 输入 / 复选 / 滑块均为可绑定变量的 16:9 画布控件，支持智能吸附对齐与网格控制。详见 `docs/office-ribbon-and-ai.md` 第 6 节。

## 8. 原生编译内核（无 wasm）、SPA 步骤与 AGPL-3.0

编辑器内核由 Rust 静态分析 + C++ 行索引/UTF-8 校验 + 内嵌 Node.js 原生 esbuild 组成，已移除 esbuild-wasm；生成代码与蓝图归入选项卡页面；区分 SPA（逐步展开）与多 HTML 文件，并配鲁棒 HTML/JS/CSS 解析。本项目许可证为 AGPL-3.0，详见 `docs/native-kernel-and-agpl.md`。
