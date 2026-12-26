import { defaultLevelConfig, FREE_SLIDE_CANVAS, pageKindForMode, type PageDocument, type ProjectMode } from '../types/index.ts';
import { nextId } from '../utils/index.ts';

/** 创建一张空白页面：新项目 / 新页面 / 切换模式都从空白页起步，再像 PPT 一样插入内容。 */
export function blankPage(mode: ProjectMode, title?: string): PageDocument {
  const kind = pageKindForMode(mode);
  return {
    id: nextId('p'),
    title: title || (kind === 'level' ? 'LEVEL 01' : '空白页面'),
    subtitle: '',
    kind,
    blocks: [],
    canvas: { ...FREE_SLIDE_CANVAS },
    ...(kind === 'level' ? { level: defaultLevelConfig(0) } : {}),
  };
}

/** 新项目默认只有一张空白页（需要示例内容时从模板库创建）。 */
export function blankPages(mode: ProjectMode): PageDocument[] {
  return [blankPage(mode)];
}
