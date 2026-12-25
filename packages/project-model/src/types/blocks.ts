export type BlockType = 'heading' | 'paragraph' | 'bullets' | 'callout' | 'stat' | 'button';
export type BlockTone = 'info' | 'success' | 'warn';
export type ButtonAction = 'next' | 'prev' | 'restart' | 'jump';

export interface HeadingBlock {
  id: string;
  type: 'heading';
  text: string;
  level: 1 | 2 | 3;
}

export interface ParagraphBlock {
  id: string;
  type: 'paragraph';
  text: string;
}

export interface BulletsBlock {
  id: string;
  type: 'bullets';
  items: string[];
}

export interface CalloutBlock {
  id: string;
  type: 'callout';
  text: string;
  tone: BlockTone;
}

export interface StatBlock {
  id: string;
  type: 'stat';
  label: string;
  value: string;
}

export interface ButtonBlock {
  id: string;
  type: 'button';
  label: string;
  action: ButtonAction;
  targetPageId?: string;
}

export type TextBlock = HeadingBlock | ParagraphBlock | BulletsBlock | CalloutBlock | StatBlock | ButtonBlock;

export interface BlockDescriptor {
  type: BlockType;
  label: string;
  summary: string;
}

export const BLOCK_CATALOG: BlockDescriptor[] = [
  { type: 'heading', label: '标题', summary: '大标题或小节标题' },
  { type: 'paragraph', label: '段落', summary: '一段正文文本' },
  { type: 'bullets', label: '要点列表', summary: '多行要点，每行一条' },
  { type: 'callout', label: '提示框', summary: '带色调的强调说明' },
  { type: 'stat', label: '数据卡', summary: '标签 + 醒目数值' },
  { type: 'button', label: '按钮', summary: '下一页 / 上一页 / 重来 / 跳转' },
];

export function createBlock(type: BlockType, id: string): TextBlock {
  switch (type) {
    case 'heading':
      return { id, type: 'heading', text: '新标题', level: 2 };
    case 'paragraph':
      return { id, type: 'paragraph', text: '在这里输入正文内容。' };
    case 'bullets':
      return { id, type: 'bullets', items: ['第一条要点', '第二条要点'] };
    case 'callout':
      return { id, type: 'callout', text: '提示信息', tone: 'info' };
    case 'stat':
      return { id, type: 'stat', label: '指标', value: '100%' };
    case 'button':
      return { id, type: 'button', label: '下一步', action: 'next' };
  }
}

export function blockSummary(block: TextBlock): string {
  switch (block.type) {
    case 'heading':
      return block.text;
    case 'paragraph':
      return block.text;
    case 'bullets':
      return block.items.join(' · ');
    case 'callout':
      return block.text;
    case 'stat':
      return `${block.label}: ${block.value}`;
    case 'button':
      return block.label;
  }
}
