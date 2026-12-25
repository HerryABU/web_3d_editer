import type { PageDocument } from '../types/index.ts';

/** 文档 · 幻灯片模式：像 PPT / Word 一样简单的多页文本。 */
export function documentPages(): PageDocument[] {
  return [
    {
      id: 'p_slide_cover',
      title: '季度方案汇报',
      subtitle: '文档 · 幻灯片模式示例',
      kind: 'slide',
      blocks: [
        { id: 'b_doc_lead', type: 'paragraph', text: '用最少的操作完成一份结构清晰的汇报：每页由标题与若干文本块组成，直接点击即可编辑。' },
        { id: 'b_doc_stat_growth', type: 'stat', label: '增长', value: '32%' },
        { id: 'b_doc_stat_cycle', type: 'stat', label: '周期', value: '6 周' },
        { id: 'b_doc_next', type: 'button', label: '开始阅读', action: 'next' },
      ],
    },
    {
      id: 'p_slide_content',
      title: '核心内容',
      subtitle: '三件事讲清楚一个方案',
      kind: 'slide',
      blocks: [
        { id: 'b_doc_heading', type: 'heading', text: '核心内容', level: 2 },
        {
          id: 'b_doc_points',
          type: 'bullets',
          items: [
            '目标：明确本季度要达成的可量化结果',
            '路径：拆解关键动作、负责人与时间节点',
            '验证：用数据复盘，并沉淀为可复用的模板',
          ],
        },
        { id: 'b_doc_callout', type: 'callout', text: '页面可在右侧切换「幻灯片 / 文档页」：幻灯片逐页演示，文档页连续阅读。', tone: 'info' },
        { id: 'b_doc_prev', type: 'button', label: '上一页', action: 'prev' },
        { id: 'b_doc_next2', type: 'button', label: '下一页', action: 'next' },
      ],
    },
    {
      id: 'p_slide_summary',
      title: '总结与下一步',
      subtitle: '把结论落到行动上',
      kind: 'slide',
      blocks: [
        { id: 'b_doc_summary_heading', type: 'heading', text: '总结与下一步', level: 2 },
        { id: 'b_doc_summary_text', type: 'paragraph', text: '本页确认结论、负责人和时间表，并导出为独立的动态文档项目，交付后仍可随时修改文本内容。' },
        { id: 'b_doc_summary_callout', type: 'callout', text: '导出后支持 Vue 与 React 两种动态文本框架，选择你团队熟悉的那一个即可。', tone: 'success' },
        { id: 'b_doc_restart', type: 'button', label: '回到封面', action: 'restart' },
      ],
    },
  ];
}
