import { BLOCK_CATALOG, WIDGET_CATALOG, type BlockDescriptor, type BlockType } from '@web3d/project-model';

/** 「插入」功能区的大按钮：插入一个内嵌实时 3D 舞台的 3D 演示块。 */
export const INSERT_3D_ACTION = {
  type: 'scene3d' as BlockType,
  icon: '3D',
  label: '插入 3D 演示',
  hint: '在页面中嵌入实时 3D 演示舞台，可旋转 / 缩放；其余页面内容都是普通文本块',
} as const;

export interface InsertRibbonGroup {
  id: 'text' | 'controls' | 'formula' | 'components';
  title: string;
  entries: BlockDescriptor[];
}

const CONTROL_WIDGETS: BlockType[] = ['radio', 'textarea', 'progress'];
const TEXT_WIDGETS: BlockType[] = ['image'];

const GROUP_LAYOUT: Array<{ id: InsertRibbonGroup['id']; title: string; types: BlockType[] }> = [
  { id: 'text', title: '文本与图形块', types: ['textbox', 'shape', 'heading', 'paragraph', 'bullets', 'callout', 'stat', 'button', ...TEXT_WIDGETS] },
  { id: 'controls', title: '交互控件', types: ['dropdown', 'input', 'checkbox', 'slider', ...CONTROL_WIDGETS] },
  { id: 'formula', title: '公式与动态文本', types: ['formula', 'stateText'] },
  {
    id: 'components',
    title: 'HTML 常用组件',
    types: WIDGET_CATALOG.map((entry) => entry.type).filter((type) => !CONTROL_WIDGETS.includes(type) && !TEXT_WIDGETS.includes(type)),
  },
];

/**
 * 把除 3D 演示外的所有块按用途分组（3D 演示由 INSERT_3D_ACTION 单独作为主按钮），
 * 目录里新增块类型时若未归类会直接抛错，避免插入面板悄悄漏项。
 */
export function insertRibbonGroups(): InsertRibbonGroup[] {
  const byType = new Map(BLOCK_CATALOG.map((entry) => [entry.type, entry]));
  const grouped = GROUP_LAYOUT.map((group) => ({
    id: group.id,
    title: group.title,
    entries: group.types.map((type) => {
      const entry = byType.get(type);
      if (!entry) throw new Error(`Insert ribbon group references unknown block type: ${type}`);
      byType.delete(type);
      return entry;
    }),
  }));
  byType.delete('scene3d');
  if (byType.size > 0) {
    throw new Error(`Block catalog entries missing from insert ribbon groups: ${[...byType.keys()].join(', ')}`);
  }
  return grouped;
}
