import type { PageDocument, ProjectMode } from '../types/index.ts';
import { demoPages } from './demo-pages.ts';
import { documentPages } from './document-pages.ts';
import { gamePages } from './game-pages.ts';
import { projectPages } from './project-pages.ts';

/**
 * 「从模板新建」的傻瓜式模板目录：每个模板自带模式与成套页面，
 * 用户只需选一个模板 + 动态文本框架即可开始，不必从空白页逐块搭建。
 */
export interface ProjectTemplateDescriptor {
  id: string;
  mode: ProjectMode;
  label: string;
  summary: string;
  icon: string;
  suggestedName: string;
  /** 模板页面构建器（每次返回全新数组对象，避免模板实例共享状态） */
  buildPages: () => PageDocument[];
}

function teachingPages(): PageDocument[] {
  return [
    {
      id: 'p_teach_cover',
      title: '课程主题：在这里填写',
      subtitle: '一节课讲清一个知识点',
      kind: 'slide',
      blocks: [
        { id: 'b_teach_lead', type: 'paragraph', text: '用一句话告诉学生：这节课学什么、为什么重要、学完能做什么。' },
        { id: 'b_teach_goal_stat', type: 'stat', label: '课时', value: '45 分钟' },
        { id: 'b_teach_level_stat', type: 'stat', label: '难度', value: '入门' },
        { id: 'b_teach_start', type: 'button', label: '开始上课', action: 'next' },
      ],
    },
    {
      id: 'p_teach_knowledge',
      title: '知识点讲解',
      subtitle: '三个要点 + 一个易错提醒',
      kind: 'slide',
      blocks: [
        { id: 'b_teach_k_heading', type: 'heading', text: '核心概念', level: 2 },
        {
          id: 'b_teach_k_bullets',
          type: 'bullets',
          items: ['是什么：用一句大白话给出定义', '为什么：说明它在实际场景中的作用', '怎么用：给出一个可照着做的例子'],
        },
        { id: 'b_teach_k_callout', type: 'callout', text: '易错点：提醒学生最容易混淆的地方。', tone: 'warn' },
        { id: 'b_teach_k_next', type: 'button', label: '进入练习', action: 'next' },
      ],
    },
    {
      id: 'p_teach_practice',
      title: '课堂练习',
      subtitle: '动手做一做，当堂检验',
      kind: 'slide',
      blocks: [
        { id: 'b_teach_p_heading', type: 'heading', text: '随堂小测', level: 2 },
        {
          id: 'b_teach_p_bullets',
          type: 'bullets',
          items: ['题目一：基础概念判断', '题目二：给出场景选择正确做法', '题目三：动手完成一个小任务'],
        },
        { id: 'b_teach_p_callout', type: 'callout', text: '完成后同桌互评，并记录仍不清楚的问题。', tone: 'info' },
        { id: 'b_teach_p_prev', type: 'button', label: '回看知识点', action: 'prev' },
        { id: 'b_teach_p_next', type: 'button', label: '课堂小结', action: 'next' },
      ],
    },
    {
      id: 'p_teach_summary',
      title: '课堂小结',
      subtitle: '回顾重点，布置课后任务',
      kind: 'slide',
      blocks: [
        { id: 'b_teach_s_heading', type: 'heading', text: '今天学到了什么', level: 2 },
        { id: 'b_teach_s_text', type: 'paragraph', text: '用三句话回顾本节课的核心概念、关键方法和易错点，并请学生补充自己的理解。' },
        { id: 'b_teach_s_callout', type: 'callout', text: '课后任务：完成练习册对应章节，并预习下一课主题。', tone: 'success' },
        { id: 'b_teach_s_restart', type: 'button', label: '重新播放', action: 'restart' },
      ],
    },
  ];
}

function pitchPages(): PageDocument[] {
  return [
    {
      id: 'p_pitch_cover',
      title: '产品名称 · 新品发布',
      subtitle: '一句话说出它解决了谁的什么问题',
      kind: 'slide',
      blocks: [
        { id: 'b_pitch_lead', type: 'paragraph', text: '用发布会的语气介绍产品：面向谁、解决什么痛点、与过去有什么不同。' },
        { id: 'b_pitch_start', type: 'button', label: '查看亮点', action: 'next' },
      ],
    },
    {
      id: 'p_pitch_stats',
      title: '三大核心亮点',
      subtitle: '用数字证明价值',
      kind: 'slide',
      blocks: [
        { id: 'b_pitch_heading', type: 'heading', text: '为什么选择我们', level: 2 },
        { id: 'b_pitch_stat_a', type: 'stat', label: '效率提升', value: '3.2x' },
        { id: 'b_pitch_stat_b', type: 'stat', label: '成本下降', value: '45%' },
        { id: 'b_pitch_stat_c', type: 'stat', label: '用户满意度', value: '4.9 / 5' },
      ],
    },
    {
      id: 'p_pitch_cta',
      title: '现在就开始体验',
      subtitle: '行动号召与联系方式',
      kind: 'slide',
      blocks: [
        { id: 'b_pitch_cta_text', type: 'paragraph', text: '说明首发优惠、体验方式或预约入口，并留下联系人信息。' },
        { id: 'b_pitch_cta_callout', type: 'callout', text: '限时首发：本月内注册即可获得专属权益。', tone: 'success' },
        { id: 'b_pitch_cta_restart', type: 'button', label: '回到封面', action: 'restart' },
      ],
    },
  ];
}

export const PROJECT_TEMPLATE_CATALOG: ProjectTemplateDescriptor[] = [
  {
    id: 'doc-quarterly',
    mode: 'document',
    label: '季度方案汇报',
    summary: '封面 → 要点 → 总结的标准汇报结构，直接替换文字即可使用',
    icon: '📊',
    suggestedName: '季度方案汇报',
    buildPages: documentPages,
  },
  {
    id: 'doc-teaching',
    mode: 'document',
    label: '教学课件',
    summary: '课程封面 → 知识点 → 随堂练习 → 课堂小结，四步完成一节课',
    icon: '📚',
    suggestedName: '教学课件',
    buildPages: teachingPages,
  },
  {
    id: 'doc-pitch',
    mode: 'document',
    label: '产品发布',
    summary: '发布会风格：封面 → 三大数据亮点 → 行动号召',
    icon: '🚀',
    suggestedName: '产品发布',
    buildPages: pitchPages,
  },
  {
    id: 'game-arena',
    mode: 'game',
    label: '多关卡挑战',
    summary: '收集能量 → 抵达信标 → 限时生存，三关即开即玩',
    icon: '🎮',
    suggestedName: '多关卡挑战',
    buildPages: gamePages,
  },
  {
    id: 'project-showcase',
    mode: 'project',
    label: '3D 交互项目',
    summary: '3D 场景 + 多页动态文本与导航，可独立运行与部署',
    icon: '▣',
    suggestedName: '3D 交互项目',
    buildPages: projectPages,
  },
  {
    id: 'demo-hero',
    mode: 'demo',
    label: '交互式小演示',
    summary: '单页 3D 场景叠加标题、要点与按钮，一分钟看懂',
    icon: '◈',
    suggestedName: '交互式小演示',
    buildPages: demoPages,
  },
];

export function findProjectTemplate(templateId: string): ProjectTemplateDescriptor | undefined {
  return PROJECT_TEMPLATE_CATALOG.find((item) => item.id === templateId);
}

export function templatesForMode(mode: ProjectMode): ProjectTemplateDescriptor[] {
  return PROJECT_TEMPLATE_CATALOG.filter((item) => item.mode === mode);
}

export function defaultTemplateForMode(mode: ProjectMode): ProjectTemplateDescriptor {
  return templatesForMode(mode)[0];
}
