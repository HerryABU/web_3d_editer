import type { PageDocument } from '../types/index.ts';

/** 独立项目模式：多页项目站（3D 场景背景 + 页面导航 + 动态文本）。 */
export function projectPages(): PageDocument[] {
  return [
    {
      id: 'p_cover',
      title: '3D 交互项目',
      subtitle: '可独立运行的 Vite + TypeScript 项目',
      kind: 'doc',
      blocks: [
        { id: 'b_cover_title', type: 'heading', text: '欢迎来到 3D 交互项目', level: 1 },
        {
          id: 'b_cover_intro',
          type: 'paragraph',
          text: '这是一个从编辑器直接生成的独立项目：三维场景由场景树与组件编译而来，页面文本与导航由所选框架渲染，可直接 npm install 后运行与部署。',
        },
        { id: 'b_cover_stat_engine', type: 'stat', label: '渲染层', value: 'WebGL' },
        { id: 'b_cover_stat_ui', type: 'stat', label: '界面层', value: '动态文本' },
        { id: 'b_cover_stat_deploy', type: 'stat', label: '产物', value: '纯静态' },
        {
          id: 'b_cover_points',
          type: 'bullets',
          items: [
            '顶部导航在页面之间切换，文本内容全部来自 content.ts',
            '页面按钮支持下一页、上一页、重来与跳转指定页面',
            '修改文本后重新导出，即可得到更新后的独立项目',
          ],
        },
        { id: 'b_cover_next', type: 'button', label: '查看能力清单', action: 'next' },
      ],
    },
    {
      id: 'p_capabilities',
      title: '能力清单',
      subtitle: '编辑器里看到的一切都会成为源码',
      kind: 'doc',
      blocks: [
        { id: 'b_cap_title', type: 'heading', text: '能力清单', level: 2 },
        {
          id: 'b_cap_list',
          type: 'bullets',
          items: [
            '场景树、组件与行为蓝图编译为确定性的 TypeScript 代码',
            '具名常量替代魔法数字，固定步长物理以 FIXED_DT 表达',
            '许可证白名单在导出前强制校验，产物附带 licenses.json',
            'Vue 与 React 两种动态文本框架可自由切换',
          ],
        },
        { id: 'b_cap_callout', type: 'callout', text: '编辑文本后重新导出，即可得到更新后的独立项目。', tone: 'info' },
        { id: 'b_cap_prev', type: 'button', label: '返回上一页', action: 'prev' },
        { id: 'b_cap_next', type: 'button', label: '运行与部署', action: 'next' },
      ],
    },
    {
      id: 'p_quickstart',
      title: '运行与部署',
      subtitle: '三步启动独立项目',
      kind: 'doc',
      blocks: [
        { id: 'b_quick_title', type: 'heading', text: '运行与部署', level: 2 },
        {
          id: 'b_quick_paragraph',
          type: 'paragraph',
          text: '解压导出的项目包，在目录中执行 npm install 安装依赖，再执行 npm run dev 启动开发服务器；npm run build 生成可部署的静态资源。',
        },
        { id: 'b_quick_callout', type: 'callout', text: '导出包已包含 licenses.json 与 README.md，便于交付与合规审查。', tone: 'success' },
        { id: 'b_quick_restart', type: 'button', label: '重新开始', action: 'restart' },
      ],
    },
  ];
}
