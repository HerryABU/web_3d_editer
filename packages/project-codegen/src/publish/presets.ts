import type { ProjectDocument } from '@web3d/project-model';
import type { HtmlPublishPresetDescriptor, HtmlPublishTier } from './types.ts';

/** 可选的 HTML 逻辑预设目录（编辑器导出面板与文档共用）。 */
export const HTML_LOGIC_PRESETS: readonly HtmlPublishPresetDescriptor[] = [
  {
    id: 'ppt',
    label: 'PPT 翻页',
    summary: '一页一屏，方向键 / 空格 / 按钮 / 触屏左右滑动翻页，底部进度点，适合演示汇报。',
  },
  {
    id: 'scroll',
    label: '滑动翻页',
    summary: '一页一屏纵向滚动吸附（scroll-snap），滚轮或触摸滑动切换，底部导航点定位。',
  },
  {
    id: 'plain',
    label: '静态长页',
    summary: '不注入翻页脚本，所有页面顺序平铺，适合嵌入 iframe、打印或自行加交互。',
  },
];

export function presetDescriptor(id: string): HtmlPublishPresetDescriptor {
  return HTML_LOGIC_PRESETS.find((item) => item.id === id) || HTML_LOGIC_PRESETS[0];
}

/** 单页默认静态长页；多页默认 PPT 翻页（最基础的演示 HTML）。 */
export function defaultPresetFor(tier: HtmlPublishTier): 'ppt' | 'plain' {
  return tier === 'multipage' ? 'ppt' : 'plain';
}

/**
 * 依据项目内容判定导出的 HTML 层级：
 * 多页 → multipage；单页含 scene3d 块 → three；其余 → interactive。
 */
export function resolveHtmlPublishTier(project: ProjectDocument): HtmlPublishTier {
  const has3d = project.pages.some((page) => page.blocks.some((block) => block.type === 'scene3d'));
  if (project.pages.length > 1) return 'multipage';
  if (has3d) return 'three';
  return 'interactive';
}
