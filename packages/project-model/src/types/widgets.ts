import type { BlockDescriptor, BlockTone, BlockType, TextBlock } from './blocks.ts';

/** 内置 HTML/JS/CSS 常用组件：可作为 PPT 画布上的独立对象拖放、编辑并导出。 */
export type WidgetBlockType =
  | 'dialog' | 'tabs' | 'accordion' | 'table' | 'radio' | 'textarea'
  | 'progress' | 'alert' | 'card' | 'badge' | 'tooltip' | 'image';

export interface WidgetBlock {
  id: string;
  type: WidgetBlockType;
  /** 按钮 / 标签 / 标题 / 表头提示 */
  label: string;
  /** 主内容（alert / card / image 说明） */
  text: string;
  /** 多行条目：tabs 标签名、accordion 标题与内容、table 行（用 | 分列）、radio 选项 */
  items: string[];
  /** 辅助内容（dialog 正文 / card 正文 / tooltip 文案） */
  detail?: string;
  /** 绑定项目变量（radio / textarea / progress） */
  variable?: string;
  /** 色调（alert / badge / card） */
  tone?: BlockTone;
  /** progress 初始值 0–100 */
  value?: number;
  /** image 地址（data: 或 http(s): 或相对路径） */
  src?: string;
  /** dialog 触发按钮文案 */
  openLabel?: string;
}

export const WIDGET_CATALOG: readonly BlockDescriptor[] = [
  { type: 'dialog', label: '对话框', summary: '点击按钮弹出/关闭模态对话框' },
  { type: 'tabs', label: '标签页', summary: '多标签切换内容面板' },
  { type: 'accordion', label: '折叠面板', summary: '原生 details/summary 折叠项' },
  { type: 'table', label: '表格', summary: '用 | 分列的数据表格' },
  { type: 'radio', label: '单选组', summary: '单选项目变量，导出后实时联动' },
  { type: 'textarea', label: '多行输入', summary: '多行文本域，可绑定项目变量' },
  { type: 'progress', label: '进度条', summary: '绑定变量后随滑块/单选实时变化' },
  { type: 'alert', label: '提示条', summary: '信息 / 成功 / 警告色调提示' },
  { type: 'card', label: '卡片', summary: '标题 + 正文 + 色调的内容卡片' },
  { type: 'badge', label: '徽章', summary: '紧凑状态标签' },
  { type: 'tooltip', label: '提示气泡', summary: '悬停 / 聚焦显示说明气泡' },
  { type: 'image', label: '图片', summary: '插入 URL 或内嵌 data 图片' },
];

export function isWidgetType(type: BlockType): type is WidgetBlockType {
  return WIDGET_CATALOG.some((entry) => entry.type === type);
}

export function isWidgetBlock(block: TextBlock): block is WidgetBlock {
  return isWidgetType(block.type);
}

/** 为新增组件提供合理的默认 16:9 画布尺寸。 */
export function widgetDefaultFrame(type: WidgetBlockType, index = 0, z = index + 1) {
  const sizes: Record<WidgetBlockType, { x: number; y: number; w: number; h: number }> = {
    dialog: { x: 120, y: 240, w: 260, h: 60 },
    tabs: { x: 120, y: 200, w: 560, h: 220 },
    accordion: { x: 120, y: 220, w: 520, h: 180 },
    table: { x: 120, y: 220, w: 620, h: 180 },
    radio: { x: 120, y: 220, w: 320, h: 160 },
    textarea: { x: 120, y: 220, w: 360, h: 140 },
    progress: { x: 120, y: 320, w: 360, h: 70 },
    alert: { x: 120, y: 180, w: 560, h: 90 },
    card: { x: 120, y: 180, w: 380, h: 180 },
    badge: { x: 120, y: 180, w: 160, h: 44 },
    tooltip: { x: 120, y: 180, w: 220, h: 60 },
    image: { x: 640, y: 160, w: 480, h: 320 },
  };
  const base = sizes[type];
  const offset = (index % 6) * 24;
  return { x: base.x + offset, y: base.y + offset, w: base.w, h: base.h, z };
}

export function createWidgetBlock(type: WidgetBlockType, id: string): WidgetBlock {
  const base: WidgetBlock = { id, type, label: '', text: '', items: [], tone: 'info' };
  switch (type) {
    case 'dialog':
      return { ...base, label: '查看说明', openLabel: '打开对话框', detail: '这里是对话框正文内容，可以切换到「编辑」状态修改文字。' };
    case 'tabs':
      return { ...base, label: '标签页', items: ['概览|这里介绍主题', '要点|这里列出关键内容', '示例|这里放演示说明'] };
    case 'accordion':
      return { ...base, label: '折叠面板', items: ['第一项|展开后显示第一项说明', '第二项|展开后显示第二项说明'] };
    case 'table':
      return { ...base, label: '数据表格', items: ['名称|数值|说明', '示例 A|12|第一行数据', '示例 B|34|第二行数据'] };
    case 'radio':
      return { ...base, label: '选择模式', items: ['方案 A', '方案 B', '方案 C'], variable: 'mode' };
    case 'textarea':
      return { ...base, label: '备注', text: '在这里输入多行内容…', variable: 'note' };
    case 'progress':
      return { ...base, label: '完成度', value: 60, variable: 'progress' };
    case 'alert':
      return { ...base, label: '提示', text: '这是一条信息提示。', tone: 'info' };
    case 'card':
      return { ...base, label: '卡片标题', detail: '卡片正文内容，支持多行说明。', tone: 'info' };
    case 'badge':
      return { ...base, label: '进行中', tone: 'success' };
    case 'tooltip':
      return { ...base, label: '悬停查看说明', detail: '这里是气泡提示内容。' };
    case 'image':
      return { ...base, label: '图片说明', src: '' };
  }
}

export function widgetSummary(block: WidgetBlock): string {
  if (block.src && block.type === 'image') return block.label ? `${block.label}：${block.src}` : block.src;
  return block.label || block.text || block.detail || block.items.join(' / ');
}
