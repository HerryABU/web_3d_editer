export type ProjectMode = 'project' | 'demo' | 'game' | 'document';
export type UiFramework = 'vue' | 'react';

export interface ProjectModeDescriptor {
  id: ProjectMode;
  label: string;
  english: string;
  summary: string;
  /** 该模式下每页的定位（页面 / 关卡 / 幻灯片） */
  pageNoun: string;
  icon: string;
}

export interface UiFrameworkDescriptor {
  id: UiFramework;
  label: string;
  version: string;
  summary: string;
  recommended: boolean;
}

export const PROJECT_MODE_CATALOG: ProjectModeDescriptor[] = [
  {
    id: 'project',
    label: '项目模式',
    english: 'Project',
    summary: '生成可独立运行的 Vite 项目：3D 场景 + 多页动态文本与页面导航',
    pageNoun: '页面',
    icon: '▣',
  },
  {
    id: 'demo',
    label: '小演示',
    english: 'Demo',
    summary: '单页迷你演示：3D 场景上方叠加标题、要点与行动按钮，适合快速展示',
    pageNoun: '演示页',
    icon: '◈',
  },
  {
    id: 'game',
    label: '游戏模式',
    english: 'Game',
    summary: '多关卡交互游戏：关卡选择、WASD 移动、收集/抵达/生存目标与胜负结算',
    pageNoun: '关卡',
    icon: '🎮',
  },
  {
    id: 'document',
    label: '文档 · 幻灯片',
    english: 'Docs & Slides',
    summary: '像 PPT / Word 一样简单的页面文本编辑：标题、段落、要点、提示、数据卡与按钮',
    pageNoun: '页面',
    icon: '📄',
  },
];

export const UI_FRAMEWORK_CATALOG: UiFrameworkDescriptor[] = [
  {
    id: 'react',
    label: 'React',
    version: '19.3.1',
    summary: '生成 App.tsx，函数组件 + Hooks 驱动动态文本与交互',
    recommended: true,
  },
  {
    id: 'vue',
    label: 'Vue',
    version: '3.5.48',
    summary: '生成 App.vue（<script setup lang="ts">），响应式 ref + computed 驱动动态文本',
    recommended: true,
  },
];

export function modeDescriptor(mode: ProjectMode): ProjectModeDescriptor {
  return PROJECT_MODE_CATALOG.find((item) => item.id === mode) || PROJECT_MODE_CATALOG[0];
}

export function frameworkDescriptor(framework: UiFramework): UiFrameworkDescriptor {
  return UI_FRAMEWORK_CATALOG.find((item) => item.id === framework) || UI_FRAMEWORK_CATALOG[0];
}
