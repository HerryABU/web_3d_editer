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

export interface HtmlPublishOptions {
  format?: HtmlPublishFormat;
  preset?: HtmlLogicPreset;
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
}
