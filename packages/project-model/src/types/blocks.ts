import type { BlockFrame } from './canvas.ts';
import {
  createWidgetBlock, isWidgetBlock, isWidgetType, WIDGET_CATALOG, widgetSummary,
  type WidgetBlock, type WidgetBlockType,
} from './widgets.ts';

export type BlockType =
  | 'heading' | 'paragraph' | 'textbox' | 'shape' | 'bullets' | 'callout' | 'stat' | 'button'
  | 'dropdown' | 'input' | 'checkbox' | 'slider'
  | 'formula' | 'stateText' | 'scene3d'
  | WidgetBlockType;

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

/** 文本框：自由排版的纯文本块，可开启 {变量}/{公式} 动态插值。 */
export interface TextboxBlock {
  id: string;
  type: 'textbox';
  title: string;
  text: string;
  dynamic: boolean;
}

/** 图形条（PPT 式形状）：文本框外围的色条 / 圆角条 / 描边条 / 分隔线 / 横幅。 */
export type ShapeKind = 'bar' | 'pill' | 'outline' | 'line' | 'banner';
export type ShapeTone = 'accent' | 'info' | 'success' | 'warn' | 'neutral' | 'dark';
export type ShapeAlign = 'left' | 'center' | 'right';

export interface ShapeBlock {
  id: string;
  type: 'shape';
  shape: ShapeKind;
  tone: ShapeTone;
  label: string;
  /** 条宽百分比（5–100） */
  width: number;
  /** 条高像素（2–180） */
  height: number;
  align: ShapeAlign;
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

/** 公式块：source 使用自然书写（√、log、a/b 等），展示时转为 LaTeX 渲染并输出结果。 */
export interface FormulaBlock {
  id: string;
  type: 'formula';
  source: string;
  caption: string;
  precision: number;
  showValue: boolean;
}

/** 文本状态机中的一个状态：条件成立时输出对应文本，支持 {变量}/{公式} 插值。 */
export interface StateTextCase {
  id: string;
  label: string;
  when: string;
  text: string;
}

/** 文本状态机块：按条件命中状态并输出动态文本。 */
export interface StateTextBlock {
  id: string;
  type: 'stateText';
  states: StateTextCase[];
}

/** PPT 式交互控件：按钮 / 下拉 / 输入 / 复选 / 滑块，可绑定项目变量并参与画布智能对齐。 */
export interface ControlBlock {
  id: string;
  type: 'dropdown' | 'input' | 'checkbox' | 'slider';
  label: string;
  /** 绑定的项目变量名（变化后同步更新动态公式 / 状态机文本 / ggbApplet） */
  variable?: string;
  /** 下拉选项，每行一项 */
  options?: string[];
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  action?: ButtonAction;
  targetPageId?: string;
}

/** 3D 演示块：在页面中嵌入一个可交互的 3D 舞台。 */
export interface Scene3dBlock {
  id: string;
  type: 'scene3d';
  title: string;
  caption: string;
  height: number;
  focusEntityId?: string;
}

export type TextBlock = (
  | HeadingBlock | ParagraphBlock | TextboxBlock | ShapeBlock | BulletsBlock | CalloutBlock | StatBlock
  | ButtonBlock | ControlBlock | FormulaBlock | StateTextBlock | Scene3dBlock | WidgetBlock
) & { frame?: BlockFrame };

export interface BlockDescriptor {
  type: BlockType;
  label: string;
  summary: string;
}

export const BLOCK_CATALOG: BlockDescriptor[] = [
  { type: 'textbox', label: '文本框', summary: '自由文本框，可开启动态文本插值' },
  { type: 'shape', label: '图形条', summary: '文本框外围的装饰条 / 色带 / 分隔线' },
  { type: 'heading', label: '标题', summary: '大标题或小节标题' },
  { type: 'paragraph', label: '段落', summary: '一段正文文本' },
  { type: 'bullets', label: '要点列表', summary: '多行要点，每行一条' },
  { type: 'callout', label: '提示框', summary: '带色调的强调说明' },
  { type: 'stat', label: '数据卡', summary: '标签 + 醒目数值' },
  { type: 'button', label: '按钮', summary: '下一页 / 上一页 / 重来 / 跳转' },
  { type: 'dropdown', label: '下拉框', summary: '选项下拉控件，可绑定动态变量' },
  { type: 'input', label: '输入框', summary: '文本输入控件，可绑定动态变量' },
  { type: 'checkbox', label: '复选框', summary: '勾选控件，可绑定动态变量（1 / 0）' },
  { type: 'slider', label: '滑块', summary: '数值滑块，可绑定动态变量并实时驱动公式' },
  { type: 'formula', label: '公式', summary: '自然书写输入，LaTeX 渲染并输出结果' },
  { type: 'stateText', label: '状态机文本', summary: '按条件切换并输出动态文本' },
  { type: 'scene3d', label: '3D 演示', summary: '在页面中嵌入可交互 3D 舞台' },
  ...WIDGET_CATALOG,
];

export function createBlock(type: BlockType, id: string): TextBlock {
  if (isWidgetType(type)) return createWidgetBlock(type, id);
  switch (type) {
    case 'heading':
      return { id, type: 'heading', text: '新标题', level: 2 };
    case 'paragraph':
      return { id, type: 'paragraph', text: '在这里输入正文内容。' };
    case 'textbox':
      return { id, type: 'textbox', title: '', text: '在这里输入文本，开启动态文本后可用 {变量} 输出数值。', dynamic: false };
    case 'shape':
      return { id, type: 'shape', shape: 'bar', tone: 'accent', label: '', width: 100, height: 8, align: 'left' };
    case 'bullets':
      return { id, type: 'bullets', items: ['第一条要点', '第二条要点'] };
    case 'callout':
      return { id, type: 'callout', text: '提示信息', tone: 'info' };
    case 'stat':
      return { id, type: 'stat', label: '指标', value: '100%' };
    case 'button':
      return { id, type: 'button', label: '下一步', action: 'next' };
    case 'dropdown':
      return { id, type: 'dropdown', label: '选择方案', options: ['方案 A', '方案 B', '方案 C'], variable: 'option' };
    case 'input':
      return { id, type: 'input', label: '输入内容', placeholder: '请输入…', variable: 'note' };
    case 'checkbox':
      return { id, type: 'checkbox', label: '启用效果', variable: 'enabled' };
    case 'slider':
      return { id, type: 'slider', label: '强度', variable: 'strength', min: 0, max: 100, step: 1 };
    case 'formula':
      return { id, type: 'formula', source: '√(9) + log(100)', caption: '', precision: 4, showValue: true };
    case 'stateText':
      return {
        id,
        type: 'stateText',
        states: [
          { id: `${id}_s1`, label: '达标', when: 'score >= 60', text: '达标：得分 {score}' },
          { id: `${id}_s2`, label: '待提升', when: '', text: '继续加油：当前 {score} 分' },
        ],
      };
    case 'scene3d':
      return { id, type: 'scene3d', title: '3D 演示', caption: '拖拽旋转 · 滚轮缩放', height: 280 };
  }
}

export function blockSummary(block: TextBlock): string {
  if (isWidgetBlock(block)) return widgetSummary(block);
  switch (block.type) {
    case 'heading':
      return block.text;
    case 'paragraph':
      return block.text;
    case 'textbox':
      return block.title ? `${block.title}：${block.text}` : block.text;
    case 'shape':
      return block.label || `${block.shape} · ${block.width}% × ${block.height}px`;
    case 'bullets':
      return block.items.join(' · ');
    case 'callout':
      return block.text;
    case 'stat':
      return `${block.label}: ${block.value}`;
    case 'button':
      return block.label;
    case 'dropdown':
      return `${block.label}：${(block.options || []).join(' / ')}`;
    case 'input':
      return `${block.label}（${block.placeholder || '输入'}）`;
    case 'checkbox':
      return block.label;
    case 'slider':
      return `${block.label}：${block.min ?? 0} ~ ${block.max ?? 100}`;
    case 'formula':
      return block.caption || block.source;
    case 'stateText':
      return block.states.map((state) => state.label || '未命名状态').join(' / ');
    case 'scene3d':
      return block.title || '3D 演示';
  }
}
