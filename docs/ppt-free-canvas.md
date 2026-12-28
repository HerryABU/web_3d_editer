# PPT 式 16:9 固定自由画布设计

## 1. 调研结论

参考主流 Web 幻灯片编辑器的共同设计（PPTist、SWYSIWYG、Google Slides / Canva 类编辑器的架构讨论）：

| 设计点 | 主流做法 | 本项目落地 |
|---|---|---|
| 画布坐标 | 固定逻辑尺寸（如 1600×900 / 1000×562.5），文件坐标与显示缩放分离 | 固定 **1280×720（16:9）**；`PageCanvas` + `BlockFrame` 均以逻辑像素存储 |
| 缩放适配 | 外层按 `scale` 占宽高，内层 `transform: scale()`；指针位移除以 `scale` 换算回逻辑坐标 | `ResizeObserver` 计算 `fitCanvasScale`，工具栏提供适应窗口 / 50% / 75% / 100% / 125%；`screenDeltaToCanvas` 统一换算 |
| 元素模型 | 所有元素共享统一变换包络 `{x,y,w,h,rotate}`，操作层面向包围盒而非元素类型 | `TextBlock & { frame?: BlockFrame }`，拖动、8 向缩放、吸附、对齐、层级全通用 |
| 交互 | 单击选中、双击进入文字编辑；拖动期间仅本地预览，pointerup 一次性提交（单步撤销）；`setPointerCapture` / 窗口级 pointermove | `useCanvasInteraction` 缓存 `latestFrameRef` 同步提交；编辑态通过 `pointerEvents` 切换，避免选字时误拖 |
| 智能吸附 | 边缘 / 中心对齐阈值约 6px，Alt 临时关闭，蓝色参考线 | `snapFrame` 对齐画布中心/边缘与其它块的左/中/右、上/中/下；Alt 关闭；`.pe-snap-guide` 显示参考线 |
| 键盘与层级 | 方向键微调（Shift 放大步长）、Delete 删除、Ctrl+D 复制、置顶/置底 | 2px / Shift 20px 微调，Delete 删除，Ctrl+D 复制并错开 24px，置顶/置底/对齐工具 |
| 发布保真 | 同一坐标空间渲染导出，避免「画布排好、导出错位」 | `frameToPercentStyle` 把 1280×720 逻辑坐标转为百分比，单/多文件 HTML 与 PDF 使用同一 16:9 纸张 |

参考：PPTist 架构（Vue3 + Pinia + Canvas 组件 + Operate 层）、SWYSIWYG 的 layer/snap-line/nudge 设计、jsbits《Design a Slides / Presentation Editor》的 DOM/SVG stage + 命令式撤销与 6px 智能对齐建议、以及「画布缩放后坐标保持正确」的逻辑尺寸 / 显示尺寸 / 指针尺寸三层换算方法。

## 2. 数据模型

- `PageCanvas { width: 1280, height: 720, mode: 'free' }`：编辑器**只提供 PPT 式 16:9 固定画布**，不再提供 Word 式文档流排版；模板页、第三方导入页与旧版 `flow` 项目在生成 / 加载时统一归一为 `free`。
- `BlockFrame { x, y, w, h, z }`：逻辑坐标，最小 40×28，自动限制在画布内；`z` 决定叠放顺序。
- `defaultBlockFrame(type, index, z)` 按块类型给出默认尺寸并逐次错开；`toSlidePages` 为模板块补齐坐标，`coerceProject` 清洗非法值并为旧文档流块补默认坐标。

## 3. 分层目录

```
packages/editor-shell/src/layout/page-editor/
├── canvas/
│   ├── canvas-math.ts            纯几何：fitScale / clamp / resize / snap / align / percent
│   ├── useCanvasInteraction.ts   指针拖动与缩放（预览 + 单次提交）
│   └── SlideCanvas.tsx           16:9 舞台、工具栏、选中框与 8 手柄、参考线、键盘微调
├── blocks/BlockBody.tsx          块内容编辑器（PPT 画布行内编辑）
└── PageEditorPanel.tsx           仅渲染 PPT 幻灯片画布
packages/project-codegen/src/publish/
├── canvas-layout.ts              BlockFrame → 百分比样式
└── page-html.ts                  自由画布页输出 pub-canvas-sheet + pub-canvas-item
```

## 4. 操作说明

- 顶栏「页面设计」中，空白页默认是 16:9 固定画布；点「+ 文本框」或在空白处**双击**快速新建文本框。
- **单击选中并拖动**；**双击块内文字进入编辑**（编辑时拖拽禁用，可正常选字 / 中文输入法）。
- 选中后拖拽 **8 个角 / 边手柄**缩放；拖动时自动显示蓝色吸附参考线，按住 **Alt** 临时关闭吸附。
- **方向键**微调 2px（Shift 20px），**Delete** 删除，**Ctrl+D** 复制并自动错开；工具栏支持对齐画布、置顶/置底、缩放与智能对齐。
- 导出的单文件 / 多文件 HTML 与 PDF 均按 16:9 等比还原块的位置与层级（`data-canvas="free"`）。
- **PPT 唯一范式**：编辑器没有 Word 文档流分支，也没有画布模式切换；发布器仍保留对历史 `flow` 字段的只读兼容。
