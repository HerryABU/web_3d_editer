# HTML 发布体系与桌面技术栈选型（ADR）

日期：2026-12-26
状态：HTML 发布 v1 已落地；3D WebGL 舞台与编辑器导出入口为下一阶段

## 1. 背景

编辑器定位是桌面软件，但**不能最终束缚在 Electron**。同一套编辑内核需要同时满足：

- Electron 桌面壳（NSIS 安装包，file:// 加载）
- 系统 WebView 壳（Tauri 2 等）或纯浏览器访问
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

## 3. 编辑器后端语言：Go / C++ / Rust 比较

> 前提：编辑器是桌面软件、且不绑定 Electron。当前仓库的代码生成 / 公式 / 场景内核全部是**纯 TypeScript 纯函数**，可在浏览器、Electron 与系统 WebView 中直接运行。问题实际是「原生壳 / 本地能力层」用什么语言，而不是重写内核。

### 3.1 桌面壳数据（公开对比资料）

| 维度 | Electron | Tauri 2（Rust） |
|---|---|---|
| 运行时 | 捆绑 Chromium + Node.js | 系统 WebView（WebView2 / WKWebView / WebKitGTK）+ Rust 核心 |
| 安装包 | 约 80–150 MB | 约 2–10 MB |
| 空闲内存 | 约 150–300 MB | 约 30–50 MB |
| 冷启动 | 1–3 秒 | 0.3–1 秒 |
| 兼容性 | 全平台渲染一致 | 依赖系统 WebView 版本 |
| 生态 | 成熟（VS Code、Slack） | 成长中，Rust 学习曲线陡 |

来源：OpenReplay《比较 Electron 和 Tauri 在桌面应用开发中的选择》(2025)、CSDN Tauri 2.0 vs Electron 实测文章。

### 3.2 语言对比（系统层 / CLI / WASM 复用）

| 维度 | Rust | Go | C++ |
|---|---|---|---|
| 性能（CPU 密集） | 约与 C++ 持平（差距 <5%），无 GC 停顿 | 慢于 Rust/C++（GC 开销，约 1.2–1.6×） | 最快，但依赖手写优化 |
| 内存安全 | 编译期保证（所有权 / 借用） | GC 保证无手动释放问题 | 手动管理，易泄漏 / 悬垂 |
| 跨平台 / WASM | 原生 + `wasm32` 一流（可复用为浏览器模块） | 原生一流；WASM 产物偏大（GC/runtime） | 原生依赖工具链（CMake/vcpkg），WASM 生态弱 |
| 桌面 WebView 壳 | Tauri 2 官方后端 | Wails | 需自行嵌 WebView2 / Qt |
| 与 TS 前端协作 | napi-rs / wasm-bindgen / CLI 子进程 | 单二进制 sidecar、CLI 最简单 | 绑定层成本高 |
| 生态与招聘 | 增长快，系统/CLI/安全强 | 云原生/CLI/并发强，语法最简单 | 音视频/游戏/已有 SDK 绑定最强 |
| 适合角色 | 统一原生层 + 可编译 WASM 的共享内核 | 独立 sidecar / CLI / 本地服务 | 只做性能热点或复用现成 C/C++ 库 |

来源：progerlib 2025 基准（Rust/C++/Go 在 JSON、SHA-256、HTTP 场景）、CSDN《Linux 上使用 Rust、Golang 和 C 进行应用开发比较》。

### 3.3 结论

1. **不重写编辑器内核**：codegen / formula 仍为纯 TS，桌面壳只是宿主之一，保证「不绑定 Electron」。
2. **原生层首选 Rust**：同一份代码可编译为 Tauri 2 后端、napi-rs 原生模块（Electron 侧）与 wasm32（浏览器侧），满足「桌面软件 + 不绑 Electron」且后续想换 Tauri 壳无需重写。
3. **Go 作为 CLI / sidecar 的可选实现**：若未来需要独立本地服务（导出任务队列、批量项目构建），Go 单二进制最简单，但不要让它承担 UI 壳。
4. **C++ 仅用于性能热点或绑定既有 C/C++ 库**，不作为业务层语言。
5. 现有 Electron 壳保留为当前交付形态（安装包已可用）；Tauri 2 壳作为下一阶段可插拔替代——两者共享同一 `publishHtml` / `compileProject` 产物协议。
