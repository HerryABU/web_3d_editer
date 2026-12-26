import type { ProjectDocument } from '@web3d/project-model';
import type {
  HtmlLogicPreset, HtmlPptTransition, HtmlPptTransitionDescriptor, HtmlPublishPresetDescriptor, HtmlPublishTier,
} from './types.ts';

/** 可选的 HTML 逻辑预设目录（编辑器导出面板与文档共用）。 */
export const HTML_LOGIC_PRESETS: readonly HtmlPublishPresetDescriptor[] = [
  {
    id: 'ppt',
    label: 'PPT 翻页',
    summary: '一页一屏的演示放映：方向键 / 空格 / 滚轮 / 按钮 / 触屏翻页，F / F5 全屏放映，O 幻灯片总览，B / W 黑屏白屏，顶部进度条与翻页转场。',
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

/** PPT 预设可选的翻页转场（编辑器导出面板与发布选项共用）。 */
export const HTML_PPT_TRANSITIONS: readonly HtmlPptTransitionDescriptor[] = [
  { id: 'slide', label: '滑动（随翻页方向）' },
  { id: 'fade', label: '淡入' },
  { id: 'zoom', label: '缩放' },
  { id: 'none', label: '无转场' },
];

const PPT_TRANSITION_IDS: readonly HtmlPptTransition[] = HTML_PPT_TRANSITIONS.map((item) => item.id);

/** 清洗转场选项：非法 / 缺省值统一回退 slide。 */
export function resolvePptTransition(value: unknown): HtmlPptTransition {
  return PPT_TRANSITION_IDS.includes(value as HtmlPptTransition) ? (value as HtmlPptTransition) : 'slide';
}

export function pptTransitionLabel(id: HtmlPptTransition): string {
  return HTML_PPT_TRANSITIONS.find((item) => item.id === id)?.label ?? id;
}

export function presetDescriptor(id: string): HtmlPublishPresetDescriptor {
  return HTML_LOGIC_PRESETS.find((item) => item.id === id) || HTML_LOGIC_PRESETS[0];
}

/** 单页默认静态长页；多页默认 PPT 翻页（最基础的演示 HTML）。 */
export function defaultPresetFor(tier: HtmlPublishTier): Extract<HtmlLogicPreset, 'ppt' | 'plain'> {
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
