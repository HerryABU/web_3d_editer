import type { SceneDocument } from '@web3d/scene-model';
import type { UiFramework, ProjectMode } from './mode.ts';
import type { PageDocument } from './pages.ts';
import type { ProjectScript } from './scripts.ts';
import type { SourceFile } from './source.ts';
import type { OutputMode } from './output.ts';

export interface ProjectDocument {
  schemaVersion: 1;
  name: string;
  mode: ProjectMode;
  /** 动态文本 / 交互 UI 使用的框架（Vue 或 React） */
  framework: UiFramework;
  scene: SceneDocument;
  pages: PageDocument[];
  /** 页面动态公式 / 状态机文本 / 动态文本框使用的变量值 */
  variables?: Record<string, number>;
  /** 游戏模式入口关卡页面 id（需显式定义后才能导出 / 预览） */
  entryPageId?: string;
  /** 随项目保留的 GeoGebra / 自定义脚本（导出 HTML 时可选附带） */
  scripts?: ProjectScript[];
  /** 用户编辑的原始源码（对应内嵌 Vite 编译后的产物） */
  sourceFiles?: SourceFile[];
  /** 成品形态：SPA 单页应用（逐步展开）或多 HTML 文件 */
  outputMode?: OutputMode;
}
