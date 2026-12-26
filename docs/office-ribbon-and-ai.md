# Office / PowerPoint 式选项卡布局、AI 生成与内嵌 Node.js + Vite 运行时

## 1. 主页布局（像 PPT / Office 一样干净）

打开编辑器后只看到：

- 顶部**标题栏**：品牌、项目名、撤销 / 重做、主题切换
- 紧随其后的**统一选项卡功能区**（9 个选项卡）
- 左侧**幻灯片缩略图条**（页面列表）
- 中央**一张空白 16:9 固定画布**（1280×720，可像 PPT 一样插入文本框并自由拖动 / 缩放）

原先占满屏幕的场景树、检查器、蓝图编辑器、动作命令栏、底部代码 / 控制台面板全部收进选项卡按需打开的抽屉，默认不显示。

## 2. 选项卡与全部 JS 功能映射

| 选项卡 | 覆盖能力（源自真实代码目录） |
|---|---|
| 文件 | 新建空白项目（Three.js / Babylon.js）、模板库 `PROJECT_TEMPLATE_CATALOG`、打开 `.json/.ggb`、保存、主题、模式 / 框架 / 引擎、控制台抽屉 |
| 开始 | 撤销 / 重做、一键版式 `SLIDE_LAYOUT_CATALOG`、常用块、16:9 画布 / 文档流切换、复制 / 删除、属性抽屉 |
| 插入 | `BLOCK_CATALOG` 全部 11 类块 + 3D 演示大按钮（目录新增块会自动出现） |
| 公式 | `FORMULA_PRESETS` 全部模板 + 动态变量取值表 |
| 动作命令 | `MOTION_COMMAND_CATALOG` 全部 7 类（圆周 / 椭圆 / 抛物线 / 碰撞翻转 / 直线 / 正弦 / 环绕相机）+ 一句话命令输入 + 蓝图入口 |
| 蓝图 | 蓝图列表、新建、打开蓝图编辑器（节点调色板 / 连线 / 分组 / 属性）、`templatesForEngine` 节点类型 |
| 3D 场景 | `PREFABS` 全部 8 类预制体、进入 3D 视口 / 返回页面、场景树与资源抽屉、检查器、Gizmo、投影、线框、聚焦、`COMPONENT_CATALOG` |
| AI 生成 | 打开 AI 生成抽屉（三段式提示词）、内嵌 Node.js + Vite 编译、生成日志 |
| 发布 | HTML 单 / 多文件、逻辑预设 `HTML_LOGIC_PRESETS`、转场 `HTML_PPT_TRANSITIONS`、GeoGebra 脚本开关、导出 HTML / PDF / GGB / ZIP、PPT 放映 |

`packages/editor-shell/src/layout/ribbon/catalog.ts` 的 `buildOfficeCommandCatalog()` 从上述真实目录自动汇总，单元测试断言无遗漏；同一份目录还用于生成 AI 的「系统功能文档」。

## 3. AI 生成：三部分提示词转发

`packages/ai-generation`（`@web3d/ai-generation`）实现：

1. **用户提示词**：用户想生成的内容（可编辑）
2. **系统提示词**：`DEFAULT_SYSTEM_PROMPT`，规定 TypeScript 严格模式、React 19 / Vue 3、Vite 7、16:9 画布 / 3D / 蓝图能力与 JSON 输出格式
3. **系统功能文档**：`catalogToDocsLines(buildOfficeCommandCatalog())` 由编辑器真实目录拼装（模式、框架、块、公式、动作命令、蓝图节点、预制体、发布预设、模板、集成能力），可在抽屉中直接编辑或一键恢复

`buildAiPromptBundle` 独立保留三个字段；`generateWithAi` 向 OpenAI 兼容 `/chat/completions` 转发时，system 消息 = 系统提示词 + 系统功能文档、user 消息 = 用户提示词，同时请求体保留 `promptBundle: { userPrompt, systemPrompt, systemDocs }` 原文便于网关审计。未配置端点时由 `generateOfflineProject` 确定性产出的 React / Vue 项目兜底，可完整体验编译链。

端点 / 模型 / API Key 仅保存在本机 `localStorage`，不写入源码或项目文件。

## 4. 内嵌 Node.js + Vite 运行时

Electron 主进程即 Node.js 运行时；`scripts/build/build-node-runtime.mjs` 从 `node_modules` 收集 Vite / React / Vue 插件及依赖闭包（81 个包）到 `packages/desktop-shell/runtime`，`electron-builder.yml` 通过 `extraResources: runtime → runtime` 随安装包分发。

- `packages/desktop-shell/src/main/vite-runtime.ts`：`resolveNodeRuntimeRoot()` 在打包后取 `resources/runtime`、开发时取 staged runtime；`compileGeneratedProject(files, framework)` 将 AI 生成的虚拟文件写入临时目录，调用内嵌 `vite.build`（React 用 `@vitejs/plugin-react`，Vue 用 `@vitejs/plugin-vue`，配置 `resolve.alias` 指向内嵌的 react/vue 包），返回 dist 文件与日志，并清理临时目录。
- IPC `web3d:desktop:compile-project` → preload `window.web3dDesktop.compileProject(files, framework)` → AI 抽屉「内嵌 Node.js + Vite 编译」按钮。
- 构建命令：`npm run build:node-runtime`（在 `desktop:build` / 打包前执行）。

## 5. 验证

- 单测：`npm test` 313/313（新增 `@web3d/ai-generation` 3 项、Office 目录完整性 1 项、内嵌 Vite React/Vue 编译 1 项）。
- Electron 40.8.5 端到端：
  - 主页仅有标题栏、9 个选项卡、缩略图条、1280×720 空白画布，动作命令栏 / 底部面板 / 右侧抽屉默认不显示；
  - 动作命令选项卡显示全部 7 类命令；蓝图选项卡可新建并打开蓝图编辑器（节点调色板 5 个入口）；
  - AI 抽屉三段式提示词齐全，系统功能文档包含「圆周运动」「geogebra_javascript.js」等真实能力；点击生成后调用内嵌 Vite 编译，**4.4 s 编译成功，产出 2 个 dist 文件**；
  - 发布选项卡含 HTML / GGB / ZIP 导出，文件选项卡含打开 / 保存。

## 6. 原始源码 ↔ Vite 编译后双视图与 PPT 式控件

### 6.1 双视图（内嵌）

项目模型新增 `ProjectDocument.sourceFiles: SourceFile[]`，保存用户编辑的**纯原始代码**（React / Vue / HTML / CSS 等），随 `.web3d.json` 一起持久化；Vite 编译产物不混入源码，按需由内嵌运行时生成。

「源码与编译」选项卡打开双栏抽屉：
- 左栏「纯原始代码」：文件列表 + 编辑区（可新增文件、编辑内容），修改后自动标记编译产物过期；
- 右栏「Vite 编译后」：调用 `web3d:desktop:compile-project` 产出 dist 文件，可查看产物源码或切换成品预览（`inlineCompiledHtml` 内联编译后的 JS/CSS 到 iframe `srcdoc`）；
- 分别提供「下载原始源码」「下载编译产物」两个 ZIP 按钮。

### 6.2 PPT 式控件与智能对齐

- 新增 `dropdown / input / checkbox / slider` 控件块，与 `button` 一起构成 5 类交互控件，全部进入「插入」选项卡并支持绑定项目变量（`variable`）；发布 HTML 渲染真实 `<select> / <input>`，`CONTROLS_SCRIPT` 将变化同步至 `window.web3dVariables`、`ggbApplet.setValue` 与 `web3d:variable-change` 事件（仅在页面含控件时注入，保证纯静态页零脚本）。
- 所有控件共享 `BlockFrame` 变换包络，支持画布自由拖动、8 向缩放、6px 边缘/中心吸附参考线（Alt 临时关闭）、20px 网格吸附、一键「智能对齐」（24px 智能吸附到画布/其它控件边缘或中心线，否则贴合网格）、「贴合网格」、六向对齐画布、置顶/置底、方向键微调、Delete/Ctrl+D。

### 6.3 验证

- `npm test` 317/317；新增源码清洗、编译产物内联预览、控件发布 HTML、网格/智能对齐/分布等单测。
- Electron 40.8.5 端到端：10 个选项卡；源码双视图自动初始化 6 个原始文件，用户编辑后内嵌 Vite 编译 **4.4 s 成功产出 2 个文件**，原始源码与编译产物下载按钮均可用；插入下拉 / 输入 / 复选 / 滑块 / 按钮 5 类控件均带画布坐标，点击「智能对齐」后位置由 176px 吸附至 174px 参考线。
