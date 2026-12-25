import type { PageDocument, TextBlock } from '../types/index.ts';
import { nextId } from '../utils/index.ts';

/**
 * PowerPoint 式「版式」：一页的文本块骨架。
 * 用户不必逐块添加，一键即可把当前页套成封面 / 要点 / 数据亮点 / 目录 / 总结 / 空白。
 */
export type SlideLayoutId = 'cover' | 'bullets' | 'stats' | 'agenda' | 'closing' | 'blank' | 'custom';

export interface SlideLayoutDescriptor {
  id: Exclude<SlideLayoutId, 'custom'>;
  label: string;
  summary: string;
}

export const SLIDE_LAYOUT_CATALOG: SlideLayoutDescriptor[] = [
  { id: 'cover', label: '封面', summary: '开场标题 + 一句话说明 + 开始按钮' },
  { id: 'bullets', label: '要点讲解', summary: '小节标题 + 三条要点 + 结论提示框' },
  { id: 'stats', label: '数据亮点', summary: '数据说明 + 三张数据卡' },
  { id: 'agenda', label: '目录议程', summary: '目录标题 + 三项目程要点' },
  { id: 'closing', label: '总结行动', summary: '小节标题 + 行动说明 + 成功提示 + 回到开头按钮' },
  { id: 'blank', label: '空白页', summary: '清空文本块，从零开始排版' },
];

const LAYOUT_SIGNATURES: Record<SlideLayoutDescriptor['id'], string> = {
  cover: 'paragraph>button',
  bullets: 'heading>bullets>callout',
  stats: 'paragraph>stat>stat>stat',
  agenda: 'heading>bullets',
  closing: 'heading>paragraph>callout>button',
  blank: '',
};

/** 页面文本块的类型签名，用于识别当前页套用了哪一个版式。 */
export function blockSignature(blocks: TextBlock[]): string {
  return blocks.map((block) => block.type).join('>');
}

/** 生成某个版式的文本块骨架（每次调用生成全新 id，避免与历史页面冲突）。 */
export function buildSlideLayoutBlocks(id: SlideLayoutDescriptor['id']): TextBlock[] {
  const block = nextId('b');
  switch (id) {
    case 'cover':
      return [
        { id: `${block}_lead`, type: 'paragraph', text: '用一句话说明这份演示的主题与价值。' },
        { id: `${block}_next`, type: 'button', label: '开始浏览', action: 'next' },
      ];
    case 'bullets':
      return [
        { id: `${block}_title`, type: 'heading', text: '核心要点', level: 2 },
        {
          id: `${block}_items`,
          type: 'bullets',
          items: ['要点一：说明背景与目标', '要点二：给出方案与路径', '要点三：补充数据与验证'],
        },
        { id: `${block}_note`, type: 'callout', text: '一句话强调本页结论。', tone: 'info' },
      ];
    case 'stats':
      return [
        { id: `${block}_lead`, type: 'paragraph', text: '用三组关键数据说明成果与变化。' },
        { id: `${block}_stat_a`, type: 'stat', label: '增长', value: '32%' },
        { id: `${block}_stat_b`, type: 'stat', label: '效率', value: '1.8x' },
        { id: `${block}_stat_c`, type: 'stat', label: '满意度', value: '96%' },
      ];
    case 'agenda':
      return [
        { id: `${block}_title`, type: 'heading', text: '目录', level: 2 },
        { id: `${block}_items`, type: 'bullets', items: ['01 背景与目标', '02 方案与路径', '03 计划与分工'] },
      ];
    case 'closing':
      return [
        { id: `${block}_title`, type: 'heading', text: '下一步行动', level: 2 },
        { id: `${block}_lead`, type: 'paragraph', text: '明确负责人、时间表与验收标准，把结论落到行动上。' },
        { id: `${block}_note`, type: 'callout', text: '感谢观看，欢迎提出问题与建议。', tone: 'success' },
        { id: `${block}_restart`, type: 'button', label: '回到开头', action: 'restart' },
      ];
    case 'blank':
      return [];
  }
}

/** 判断当前页最接近哪个版式（自定义排版返回 custom，关卡页不参与识别）。 */
export function slideLayoutOf(page: PageDocument): SlideLayoutId {
  if (page.kind === 'level') return 'custom';
  const signature = blockSignature(page.blocks);
  for (const layout of SLIDE_LAYOUT_CATALOG) {
    if (LAYOUT_SIGNATURES[layout.id] === signature) return layout.id;
  }
  return 'custom';
}

export function canApplySlideLayout(page: PageDocument): boolean {
  return page.kind !== 'level';
}

/**
 * 把指定页面套用为某个版式（替换该页文本块，标题与副标题保持不变）。
 * 关卡页或未知页面返回原数组，保证不可变更新语义。
 */
export function applySlideLayout(pages: PageDocument[], pageId: string, layoutId: SlideLayoutId): PageDocument[] {
  const target = pages.find((page) => page.id === pageId);
  if (!target || !canApplySlideLayout(target) || layoutId === 'custom') return pages;
  const blocks = buildSlideLayoutBlocks(layoutId);
  return pages.map((page) => (page.id === pageId ? { ...page, blocks } : page));
}
