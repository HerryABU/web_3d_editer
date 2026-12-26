import type { AiCatalogInput, AiPromptBundle } from './types.ts';

export const DEFAULT_SYSTEM_PROMPT = `你是 Web3D Studio 的代码生成助手。编辑器使用 TypeScript 严格模式、React 19 / Vue 3 与 Vite 7，支持固定 16:9 自由画布、Three.js / Babylon.js 3D 场景、行为蓝图与 GeoGebra .ggb 互操作。
请严格依据「系统功能文档」中列出的真实能力生成代码，不要凭空发明不存在的 API。
输出必须是一个 JSON 对象：{"explanation":"简短中文说明","files":[{"path":"相对路径","content":"文件内容"}]}。
生成的项目必须包含 index.html、package.json、vite.config.js 与 src/ 下的入口文件，可直接交给内嵌 Node.js + Vite 运行时编译。`;

/** 由编辑器实际功能目录生成系统功能文档（不是通用模板）。 */
export function buildSystemFunctionDocs(catalog: AiCatalogInput): string {
  const list = (items: string[]) => items.length ? items.map((item) => `- ${item}`).join('\n') : '- （无）';
  return [
    '# Web3D Studio 系统功能文档',
    '## 项目模式', list(catalog.modes),
    '## 动态文本框架', list(catalog.frameworks),
    '## 页面块类型（16:9 画布 BlockFrame {x,y,w,h,z}）', list(catalog.blocks),
    '## 公式模板（自然书写 → LaTeX）', list(catalog.formulas),
    '## 动作命令（一句话生成行为蓝图）', list(catalog.motionCommands),
    '## 蓝图节点', list(catalog.blueprints),
    '## 3D 预制体', list(catalog.prefabs),
    '## HTML 发布预设', list(catalog.htmlPresets),
    '## 项目模板', list(catalog.templates),
    '## 集成能力', list(catalog.integrations),
  ].join('\n');
}

/** 组装三部分提示词；不修改任何字段，方便 UI 预览与日志审计。 */
export function buildAiPromptBundle(
  userPrompt: string,
  systemPrompt: string,
  systemDocs: string,
): AiPromptBundle {
  return {
    userPrompt: userPrompt.trim(),
    systemPrompt: systemPrompt.trim() || DEFAULT_SYSTEM_PROMPT,
    systemDocs: systemDocs.trim(),
  };
}

/** 转为 OpenAI 兼容消息，同时把三部分原文原样放在请求体的 promptBundle 字段中转发。 */
export function toOpenAiMessages(bundle: AiPromptBundle): Array<{ role: 'system' | 'user'; content: string }> {
  return [
    { role: 'system', content: bundle.systemPrompt + (bundle.systemDocs ? `\n\n${bundle.systemDocs}` : '') },
    { role: 'user', content: bundle.userPrompt },
  ];
}
