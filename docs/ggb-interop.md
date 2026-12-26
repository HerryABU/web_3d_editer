# GeoGebra `.ggb` 互操作（导入 / 导出）

编辑器支持直接打开 GeoGebra 构造文件（`.ggb`）并把当前项目写回 `.ggb`：
顶栏「加载」按钮接受 `.web3d.json` 与 `.ggb`（按扩展名或 `PK\x03\x04` ZIP 魔数自动分流），
「导出 GGB」按钮把当前 3D 场景、项目变量与页面文本打包成标准 GeoGebra ZIP。

- 纯逻辑包：`packages/ggb-format`（`@web3d/ggb-format`，无第三方运行时依赖）
- 编辑器接线：`packages/editor-shell/src/app/ggb-io.ts` + `App.tsx` 的 `handleLoad` / `handleExportGgb`
- 顶栏 UI：`TopBar.tsx` 的「加载」`[data-load]` 与「导出 GGB」`[data-export-ggb]`

## 1. `.ggb` 文件结构

`.ggb` 是 ZIP 容器，核心条目：

| 条目 | 说明 |
|---|---|
| `geogebra.xml` | 必需；`<geogebra format version app>` 根节点，含 `<gui>`、`<kernel>`、`<construction>` |
| `geogebra_thumbnail.png` | 可选；导出 API 支持传入 `thumbnailPng`，编辑器按钮暂不附带 |
| `geogebra_defaults2d.xml` / `geogebra_defaults3d.xml` / `geogebra_javascript.js` | GeoGebra 应用自身保存的默认样式 / 脚本；本包读写时只保留 / 生成 `geogebra.xml` |

`<construction>` 子节点按出现顺序保留为 `GgbItem`：

- `<element type="…" label="…">`：对象本体（样式、坐标、矩阵等子节点保留原始 `XmlNode`）
- `<command name="…"><input a0="…"/><output a0="…"/></command>`：GeoGebra 命令调用
- `<expression label="…" exp="…"/>`：自由对象的定义表达式（文本形如 `"..."`）

ZIP 读写自行实现（`src/zip/`：CRC-32、raw deflate 走 Web `CompressionStream`/`DecompressionStream`、EOCD / 中央目录解析、store 回退），
在浏览器（Electron Chromium）与 Node 18+ 均可用；XML 解析 / 序列化同样为纯 TS（`src/xml/`），不依赖 DOM 或 lxml。

## 2. 分层目录（`packages/ggb-format/src/`）

| 目录 | 文件 | 职责 |
|---|---|---|
| `zip/` | `crc32.ts`、`deflate.ts`、`zip-read.ts`、`zip-write.ts` | CRC、raw deflate 封装、读 ZIP 条目、构建 ZIP（确定性时间戳、UTF-8 文件名、可压缩条目） |
| `xml/` | `xml-node.ts`、`xml-parse.ts`、`xml-write.ts` | `XmlNode` 节点模型、XML 解析（声明 / 注释 / DOCTYPE / CDATA / 实体、拒绝多根与未闭合）、转义与格式化输出 |
| `geometry/` | `coordinates.ts`、`color.ts`、`quadric.ts`、`labels.ts` | GeoGebra ↔ 编辑器坐标、RGB ↔ Hex、quadric / conic 矩阵与球面互转、标签分配与合法性 |
| `geogebra/` | `model.ts`、`accessors.ts`、`nodes.ts`、`parse-document.ts`、`serialize-document.ts` | `GgbDocument` 模型、元素字段读取、XML 节点构造器、`parseGgbXml`、`serializeGgbXml`（含 `gui` / `euclidianView3D` / `kernel` 模板） |
| `import/` | `scan.ts`、`sphere-resolver.ts`、`scene-builder.ts`、`project-builder.ts`、`import-ggb.ts` | 扫描归类、球体解析、GeoGebra → 编辑器场景 / 项目、`importGgbBytes` / `importGgbXml` |
| `export/` | `document-builder.ts`、`export-ggb.ts` | 项目 → `GgbDocument`、`exportGgbXml` / `exportGgb`（ZIP 字节） |

## 3. 几何映射

### 坐标

GeoGebra 世界（x 右、y 进屏、z 上）与编辑器场景（Three.js：x 右、y 上、z 朝观察者）相差绕 X 轴 +90° 的纯旋转：

- `ggbToEditor([x, y, z]) → [x, z, -y]`
- `editorToGgb([x, y, z]) → [x, -z, y]`
- 转换器消除 `-0`，保持尺寸 / 半径不变

### 3D `quadric` 矩阵（10 个上三角系数）

`[x, y, z, 1]` 的对称 4×4 矩阵上三角：

`A0=m00(x²) A1=m11(y²) A2=m22(z²) A3=m33(常数) A4=m01(xy) A5=m02(xz) A6=m12(yz) A7=m03(x) A8=m13(y) A9=m23(z)`

即 `F = A0x² + A1y² + A2z² + 2A4xy + 2A5xz + 2A6yz + 2A7x + 2A8y + 2A9z + A3 = 0`。
球面（球心 `(cx,cy,cz)`、半径 `r`）：对角与交叉项 `A0=A1=A2=1`（等价常数倍）、其余交叉项 0、`A3 = cx²+cy²+cz²-r²`、`A7=-cx`、`A8=-cy`、`A9=-cz`。
`sphereQuadric()` 生成该矩阵，`sphereFromQuadric()` 仅在「对角相等、交叉项为 0、半径平方 > 0」时识别为球。

2D `conic` 矩阵（6 个系数）用于导入摘要里的圆方程文本，不进入 3D 场景。

### 导入（`.ggb` → `ProjectDocument`）

以 `createBlankProject` 一张空白项目页起步，`mode: 'project'`、`framework` 默认 React、`engine` 默认 `threejs`（可被编辑器当前引擎覆盖）：

| GeoGebra 内容 | 编辑器落点 |
|---|---|
| `construction/@title` | 项目名 / 页面标题（缺省 `GeoGebra 导入`） |
| 数值 `numeric`（含 `<value val>`） | 项目变量 `variables[label] = value` + 页面「数值与滑动条」要点列表（标出滑动条范围） |
| 函数 `function` / `functionnvar` | 页面「函数」要点列表（取 `<expression>`，否则取命令文本） |
| 文本 `text` / `inlinetext` | 文本框块（`title = 标签`，正文解码 GeoGebra 字符串转义） |
| 可见非辅助的球面（见下） | 场景 `sphere` 实体（`radius`、材质颜色取 `objColor`、位置经 `ggbToEditor`） |
| 可见 `point3d` | 场景小尺寸点球（半径 0.08，名称 `点 <label>`） |
| 其余可见几何 / 代数对象 | 页面「几何对象」要点列表（点坐标、圆方程、命令调用文本） |
| 汇总 | 标题块、摘要段落、警告提示框（若存在 2D 对象 / 多面体 / 未映射对象）、有 3D 映射时插入 `scene3d` 块 |

球体解析（`sphere-resolver.ts`）两条来源：

1. 元素自带 `<matrix A0..A9>`（旧格式 / 保存后的自由对象）→ 直接识别标准球面矩阵；
2. 元素由 `Sphere(球心点, 半径)` 命令生成（GeoGebra 5+ 保存的样例常省略 `matrix`）→ 读取球心 `point3d` 坐标与半径数值元素（或数值字面量）。

场景骨架：空场景 + 平移后的主相机（按实体包围范围自动取景）+ 平行主光源，根顺序「相机 → 光源 → 几何体」。

### 导出（`ProjectDocument` → `.ggb`）

| 编辑器内容 | GeoGebra 元素 / 命令 |
|---|---|
| 项目变量（合法 GeoGebra 标签、非保留名 `x/y/z/e/i/π`） | `numeric` 元素（`<value>` + `<slider min max width x y horizontal fixed showAlgebra>`，范围按值自动取 `[0, 2v+1]` 或 `[2v-1, 0]`） |
| 场景球体（`mesh.shape='sphere'` 且半径 > 0.1） | 半径 `numeric`（隐藏）+ 球心 `point3d`（隐藏）+ `Sphere(球心, 半径)` 命令 + `quadric` 元素（`show`、颜色、`eqnStyle`、单位本征向量、`<matrix A0..A9>`） |
| 场景点实体（`sphere` 且半径 ≤ 0.1，导入时由 `point3d` 产生） | 单个 `point3d` 元素（还原为 GeoGebra 空间点） |
| 场景盒体（`mesh.shape='box'`） | 底面 4 点 + 顶面基准点（`point3d`，隐藏）+ `Prism(A,B,C,D,E)` 命令 + 22 个输出元素（1 `polyhedron` + 3 顶面点 + 6 `polygon3d` + 12 `segment3d`，类型顺序与官方 `cube.ggb` 样例一致） |
| 页面文本（页标题、标题 / 段落 / 文本框 / 提示框 / 要点 / 数据卡 / 公式 / 状态机文本 / 按钮） | `expression label exp="\"…\""` + `text` 元素（`startPoint` 逐行下移；转义 `\`、`"`、换行、制表符）；`卡片` 拼为多行文本 |
| 其他几何（圆柱 / 平面 / 自定义） | 跳过并记入 `warnings`；2D 块 `shape` / `scene3d` 不写入 |

`serializeGgbXml` 输出顶层顺序 `gui →（uses3D 时）euclidianView3D → kernel → scripting → construction`，
根属性含 `format="5.0" version="5.0.786.0" app="classic" platform="w"` 与 `xsi:noNamespaceSchemaLocation`。
`exportGgb` 的 ZIP 确定性：固定 DOS 时间（2026-01-01）、同一输入 + `date` 参数生成完全相同的字节。

## 4. 公开 API（`@web3d/ggb-format`）

```ts
import { importGgbBytes, importGgbXml, exportGgb, exportGgbXml, readGgbXml } from '@web3d/ggb-format';

const { project, scan, scene, warnings, doc } = await importGgbBytes(bytes, { engine: 'threejs', framework: 'react' });

const { bytes, xml, doc: ggb, stats, warnings } = await exportGgb(project, { date: '2026-12-26', thumbnailPng });
```

- 导入失败均抛出中文错误：非 ZIP / 缺少 `geogebra.xml` / 非 `<geogebra>` 根节点 / 缺少 `<construction>` / ZIP 条目损坏或加密。
- 导出可选 `thumbnailPng` 写入 `geogebra_thumbnail.png`；编辑器按钮暂不生成缩略图。
- 编辑器纯逻辑入口（`ggb-io.ts`）：`isGgbFileName`、`isGgbBytes`、`ggbExportFilename`、`loadGgbProject`、`planGgbExport`。

## 5. 验证与实测

- **单测**：`packages/ggb-format/tests/` 24 项（ZIP store / deflate / CRC / 确定性 / 非法输入；XML 实体、CDATA、转义回读、错误；quadric 球面编解码与拒绝椭球 / 双曲面；conic 圆方程、坐标往返、标签、颜色；`parseGgbXml` / `serializeGgbXml` 顺序与往返；扫描归类；导入映射；导出球 / 盒 / 点 / 变量 / 文本 + 再导入 + 字节确定 + 警告）；`packages/editor-shell/tests/ggb-io.test.ts` 4 项（详见第 7 节）。
- **官方样例**：对下载自 `geogebra/geogebra` 的 18 个 `.ggb`（`cube-and-sphere`、`cube`、`polyhedron`、`mode_prism`、`cone`、`tetrahedron-and-plane`、`spring` 301 元素 / 201 变量、`mode_spherepointradius`、`circles`、`ggmexample`、`salade` 232 元素 / 160 变量、`material-VrT75QCK`、`svgs`、`ziptest` 及在线样例 `sample-3d`（标题「地球儀」）、`sample-bjgcgs8w`、`sample-kqxzj7na`、`sample-aMDexf4s`）全部可被导入，无崩溃；
  - `cube-and-sphere.ggb`：34 元素 → 2 变量（h、r）、2 空间点 + 1 球（`Sphere(Point, r)` 命令球经 `sphere-resolver` 解析）+ 3 条几何摘要；
  - `mode_spherepointradius.ggb`：9 元素 → 2 球 + 1 点；
  - `sample-3d.ggb`：19 对象 → 球 1、点 4、变量 1、8 个页面块（`heading/paragraph/callout/scene3d/heading/bullets/heading/bullets`）；
  - `sample-bjgcgs8w.ggb`：26 对象 → 3 变量（φ、r、f）、球 1、点 5 + 警告（`quadriclimited` 非标准球面跳过）。
- **Electron 40.8.5 端到端**（真实 `editor-shell/dist` + `desktop-shell/dist/preload.cjs`，隐藏窗口 + DOM 截图不可用环境，脚本化文件选择与下载捕获）：
  - 导入 `sample-3d.ggb`：顶栏项目名与页面标题均变为「地球儀」，页面摘要「共 19 个对象：… 已映射到 3D 场景：球体 1 个、点 4 个」，8 个块、含 `scene3d` 块；
  - 点击「导出 GGB」：捕获下载 `地球儀.ggb` 28,594 B；解包得 `geogebra.xml` 119,452 字符（UTF-8 文本字符数；实际字节见文件），`format 5.0`、`uses3D=true`、元素 `numeric 2 / point3d 5 / quadric 1 / text 8`、命令 `Sphere 1`、quadric 含 `<matrix A0="1"…>`；再经 `importGgbBytes` 验证还原 1 球 + 4 点 + 2 变量 + 16 个元素。
  - 渲染进程仅出现 Electron 默认的 CSP 安全提示警告（无运行时错误）。
- 质量门：`tsc --noEmit` 0；`npm test` 299/299；`check:licenses` 25 项通过；`check:dependencies` 通过；`npm run build -w @web3d/editor-shell` 成功。

## 6. 边界与已知限制

- 多面体（`polyhedron` / `net` / `quadriclimited` 非球面 / 圆锥等）导入时不会逐面重建为场景实体，只在摘要文案与警告里保留说明；导出侧仅 `box` → `Prism` 这一条可往返路径。
- 2D 图形（点 / 线段 / 圆 / 函数图像 / 多边形）只进入页面摘要，不进入 3D 场景。
- 导出球体同时在 `quadric` 元素中写入 `<matrix>` 与对应 `Sphere` 命令；GeoGebra 加载命令时通常会重算并覆盖矩阵，两者数值一致。未在真实 GeoGebra Classic 桌面应用中人工打开验证（本机无 GeoGebra 桌面环境），结论来自官方 XSD / 官方样例结构 + 自身往返解析 + Electron 端到端。
- 文本块转 `.ggb` 后是按块换行的 `text` 元素（不是 GeoGebra 文本框富文本），不保留字体 / 颜色样式。
- ZIP 读取不支持加密条目与 ZIP64（GeoGebra 样例均为常规 ZIP）。
- 从编辑器导出暂不附带 `geogebra_thumbnail.png`（API 已预留 `thumbnailPng`）。

## 7. GeoGebra JavaScript 加载、HTML 输出与 Rust / C++ / Node.js 加速

### 7.1 `.ggb` 中的脚本来源

依据官方 `ggb.xsd` / `common.xsd` 与样例，`.ggb` 的脚本分布在三处：

| 位置 | 语言 | 触发时机 |
|---|---|---|
| ZIP 内 `geogebra_javascript.js` | JavaScript（常见 `function ggbOnInit() {}`） | 构造加载 |
| `<element>` 子节点 `<ggbscript val="…" onUpdate="…"/>` | GeoGebra Script（如 `SetValue[a, 5]`） | 对象点击 / 更新 |
| `<element>` 子节点 `<javascript val="…"/>` | JavaScript（如 `ggbApplet.setCoords('P', 1, 2, 3)`） | 对象点击 |
| 根 `<scripting language disabled blocked/>` | 设置 | — |

`@web3d/ggb-format/src/scripts/` 分层处理：

- `scan-scripts.ts`：从 ZIP 条目与 XML 提取脚本（忽略官方默认空存根 `function ggbOnInit() {}`）；
- `ggb-script-to-js.ts`：`splitStatements` / `splitArguments` + `transpileGgbScript` 将 GeoGebra Script 转译为 `ggbApplet.*` JS 调用（`SetValue`、`SetCoords`、`SetColor`、`SetVisible`、`StartAnimation`、`UpdateConstruction`、`EvalCommand` 等 20 余条命令；表达式中的变量名按已知标签替换为 `ggbApplet.getValue("x")`；未知命令降级为 `evalCommand` 并记警告）；
- `project-scripts.ts`：产出 `ProjectScript[]` 写入 `ProjectDocument.scripts`（`code` 保留原文，`executable` 为可执行 JS，`calls` / `warnings` 为静态分析）；
- `attach-scripts.ts`：导出时写回 `<scripting>`、对象 `<ggbscript>` / `<javascript>` 与 `geogebra_javascript.js`，脚本占用的标签预先保留避免分配冲突。

`coerceProject` 对 `scripts` 做白名单清洗（来源 / 事件 / 语言 / 长度上限），保证 `.web3d.json` 往返安全。

### 7.2 导出 HTML 附带 GeoGebra JS（用户可选）

`packages/project-codegen/src/publish/ggb-runtime.ts` 生成自包含的 `ggbApplet` 兼容运行时（`getValue` / `setValue` / `getCoords` / `setCoords` / `setColor` / `setVisible` / `setCaption` / `setSliderMin` / `setSliderMax` / `evalCommand` / `updateConstruction` / `registerObjectUpdateListener` 等），并用项目变量与场景实体初始化对象表；加载脚本注册到 `load` 事件（含 `ggbOnInit` 钩子），对象脚本注册到 `click` / `update` 事件，异常集中写入 `window.web3dGgb.errors`。

- `publishHtml(project, { includeGgbScripts: true })`：单文件内联运行时与脚本；多文件输出 `assets/ggb-runtime.js` 并由各页引用。
- 编辑器「导出 HTML」菜单在项目含脚本时显示「GeoGebra 脚本」勾选框（默认勾选），取消则 HTML 不带运行时；日志输出附带脚本数。
- 运行时代码经 `vm.Script` 语法诊断，避免坏脚本阻断页面。

### 7.3 桌面原生流水线（Rust + C++ + Node.js）

桌面壳加载 `.ggb` 时经 `web3d:desktop:import-ggb` IPC 走 `packages/desktop-shell/src/main/ggb-loader.ts`，由 Node.js 主进程编排：

1. **Rust（`rust-core` 0.2.0）**：`ggbZipIndex` 解析 ZIP EOCD + 中央目录（路径 / 压缩方式 / 大小 / CRC / 本地头偏移），`ggbScriptScan` 快速字节级扫描 `<ggbscript>` / `<javascript>`；
2. **C++（`cpp-render` 0.2.1）**：`inflateRaw`（自包含 RFC1951 解码器，`native/cpp-render/src/inflate.h`）与 `zipCrc32`（IEEE 多项式），不依赖进程内 zlib 符号，因此在 Node 22 与 Electron 40（Node 24）下 ABI 一致；
3. **Node.js**：原生层不可用时用 `node:zlib.inflateRawSync` 兜底；`node:vm.Script` 对转译后的 JS 做语法校验；返回 `diagnostics`（原生层版本、解压器、条目数、脚本命中、语法错误、耗时）；
4. 复用 `importGgbEntries(entries)` 完成纯逻辑映射，与浏览器路径共用同一套模型。

`native-bridge` 暴露同名方法与纯 TS 回退（包括 `DecompressionStream` 解压），单测验证原生与回退结果一致。Node.js 独立命令行入口：

```bash
node --import tsx scripts/ggb/import-ggb.mjs <file.ggb> [out.web3d.json]
```

### 7.4 脚本与原生链路实测

- 单测：`ggb-format` 24 项（含转译 / 扫描 / 往返 / 标签冲突补建隐藏按钮）、`project-codegen` 4 项（HTML 单文件 / 多文件 / `ggbApplet` 沙箱执行 / 异常隔离）、`native-bridge` 原生与回退对照、`desktop-shell` 原生流水线与 `vm` 语法诊断、`editor-shell` 桌面桥注入；全量 `npm test` 299/299。
- Electron 40.8.5 端到端：真实 editor dist + preload + IPC，加载含全局 JS 与 `SetValue[r, 5]` 点击脚本的 `scripted-e2e.ggb` → 原生层 `rust-core=0.2.0 / cpp-render=0.2.1` 均加载，解压器 `cpp-render`，`scriptHits=1`、`syntaxErrors=0`，项目名「E2E 脚本构造」、3 变量、2 脚本；勾选「GeoGebra 脚本」导出 3D HTML（859,180 B），含 `window.ggbApplet`、`ggbOnInit` 与 `window.web3dGgb.on("click", "btn", …)`；点「导出 GGB」得 2,476 B，再经原生流水线还原 2 段脚本。
- 修复记录：Electron `file://` 下 Blob Worker 被同源策略拦截，桌面桥路径改用 `esbuild.initialize({ wasmModule, worker: false })`，使含 3D 舞台的 HTML 导出可在桌面壳正常完成。
