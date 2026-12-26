# HTML 发布体系与桌面技术栈选型（ADR）

日期：2026-12-26
状态：HTML 发布 v1 已落地（编辑器顶栏已接入「导出 HTML」与桌面端「导出 PDF」）；3D WebGL 舞台仍在下一阶段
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
| `three` | 单页、含 scene3d 块 | 3D HTML（v1 用 `.blk-scene3d` 舞台，二阶段接入 WebGL 引擎） |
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

### 二阶段规划（3D HTML 真 WebGL）

1. 复用 `compileScene(project.scene)` 生成场景代码
2. 在编辑器侧用 `bundleVirtualFiles`（esbuild-wasm）打成单段 ESM
3. 导出时把 `./vendor/three.mjs`（或 babylon）与场景 bundle 一并作为产物文件（多文件），单文件模式则内联 importmap + 脚本
4. scene3d 块挂载到 `<canvas class="pub-scene">`，PPT / scroll 预设翻到该页时懒启动渲染循环

## 3. 编辑器后端语言（已由新 ADR 取代）

本节原比较了 Tauri 2、Go、Rust、C++ 并建议原生层用 Rust、Tauri 作替代壳、Go 做 sidecar。**最终决策已变更**，见 `desktop-native-architecture.md`：

- 桌面壳固定 Electron（Node.js 系），不采用 Tauri（WebView 兼容性不可控）。
- 原生层采用 **Rust + C++** 组合：Rust 做计算/IO 扩展，C++ 做渲染热路径与原生库绑定；页面渲染介入走 Electron 内嵌的 Chromium/Skia（离屏 `printToPDF` / `capturePage`）。
- **不采用 Go**。
