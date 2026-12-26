import type { ProjectFile } from '../types.ts';

/**
 * HTML 成品层级：
 * - interactive：单页交互式 HTML（文本 / 图形条 / 公式 / 状态机文本，无多页）
 * - three：单页 + 3D 演示块（scene3d）的 3D HTML
 * - multipage：多页 HTML（可含 3D 演示块）
 */
export type HtmlPublishTier = 'interactive' | 'three' | 'multipage';

/** single-file：全部页面内联在一个 HTML；multi-file：每页独立 HTML + 共享 assets，靠链接翻页 */
export type HtmlPublishFormat = 'single-file' | 'multi-file';

/** 逻辑预设：ppt 翻页 / scroll 滑动吸附 / plain 静态长页 */
export type HtmlLogicPreset = 'ppt' | 'scroll' | 'plain';

/** PPT 预设翻页转场：slide 方向感知滑动 / fade 淡入 / zoom 缩放 / none 无动画（尊重 reduce-motion） */
export type HtmlPptTransition = 'slide' | 'fade' | 'zoom' | 'none';

export interface HtmlPptTransitionDescriptor {
  id: HtmlPptTransition;
  label: string;
}

/** 已编译的 3D 场景舞台：浏览器可执行 ESM（裸导入由成品生成的 importmap 解析）。 */
export interface HtmlSceneStage {
  code: string;
}

export interface HtmlPublishOptions {
  format?: HtmlPublishFormat;
  preset?: HtmlLogicPreset;
  /** 仅 single-file + ppt 预设生效的翻页转场（缺省 slide） */
  transition?: HtmlPptTransition;
  /** 可选：真实 WebGL 舞台源码；提供后含 scene3d 块的项目输出 iframe + importmap 舞台（否则保留静态立方体占位） */
  sceneStage?: HtmlSceneStage;
  /** 3D 舞台运行时资源（键为 vendor 文件名，如 three.mjs / rapier.mjs / babylon.mjs / havok.mjs） */
  vendor?: Record<string, string>;
  /** 用户启用时把项目内的 GeoGebra / 自定义脚本与 ggbApplet 运行时附带进 HTML */
  includeGgbScripts?: boolean;
}

export interface HtmlPublishPresetDescriptor {
  id: HtmlLogicPreset;
  label: string;
  summary: string;
}

export interface HtmlPublishResult {
  tier: HtmlPublishTier;
  format: HtmlPublishFormat;
  preset: HtmlLogicPreset;
  /** 入口文件（相对产物根目录） */
  entry: string;
  pageCount: number;
  files: ProjectFile[];
  /** 全部文件 UTF-8 字节数之和 */
  totalBytes: number;
  /** 是否已启用真实 WebGL 3D 舞台（sceneStage 有效且项目含 scene3d 块） */
  liveScene: boolean;
  /** 实际附带进 HTML 的 GeoGebra / 自定义脚本数 */
  ggbScripts: number;
  /** 仅 single-file + ppt 预设返回：实际生效的翻页转场 */
  transition?: HtmlPptTransition;
}
