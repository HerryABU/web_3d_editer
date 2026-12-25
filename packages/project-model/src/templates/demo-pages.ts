import type { PageDocument } from '../types/index.ts';

/** 小演示模式：单页 3D 场景 + 叠加文本与行动按钮。 */
export function demoPages(): PageDocument[] {
  return [
    {
      id: 'p_demo',
      title: '交互式 3D 小演示',
      subtitle: '一分钟看懂你的三维场景',
      kind: 'demo',
      blocks: [
        {
          id: 'b_demo_lead',
          type: 'paragraph',
          text: '三维场景实时渲染在背景中，标题、要点与按钮以动态文本叠加在上方，适合做产品演示、作品展示或交互提案。',
        },
        { id: 'b_demo_stat_scene', type: 'stat', label: '渲染', value: '实时' },
        { id: 'b_demo_stat_text', type: 'stat', label: '文本', value: '动态' },
        {
          id: 'b_demo_points',
          type: 'bullets',
          items: ['单页结构，打开即看', '支持重播与再次体验', '导出为独立 Vite 项目'],
        },
        { id: 'b_demo_callout', type: 'callout', text: '在编辑器里修改文本与场景，导出后即可分享给小演示的观众。', tone: 'info' },
        { id: 'b_demo_replay', type: 'button', label: '重新播放', action: 'restart' },
      ],
    },
  ];
}
