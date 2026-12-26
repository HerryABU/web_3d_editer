export type RibbonTabId = 'home' | 'insert' | 'formula' | 'scene';

export interface RibbonTabDescriptor {
  id: RibbonTabId;
  label: string;
  hint: string;
}

export const RIBBON_TABS: RibbonTabDescriptor[] = [
  { id: 'home', label: '开始', hint: '一键版式与常用块' },
  { id: 'insert', label: '插入', hint: '文本框、公式、状态机文本与 3D 演示' },
  { id: 'formula', label: '公式', hint: '公式模板与动态变量取值' },
  { id: 'scene', label: '3D 演示', hint: '插入 3D 演示舞台' },
];
