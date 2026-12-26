import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAiPromptBundle, buildSystemFunctionDocs, DEFAULT_SYSTEM_PROMPT,
  generateOfflineProject, generateWithAi, parseGeneratedFiles, toOpenAiMessages,
} from '../src/index.ts';

const catalog = {
  modes: ['项目模式', '演示模式'], frameworks: ['React 19', 'Vue 3'],
  blocks: ['文本框', '3D 演示'], formulas: ['勾股定理'], motionCommands: ['圆周运动'],
  blueprints: ['behavior-self'], prefabs: ['球体'], htmlPresets: ['ppt'],
  templates: ['教学课件'], integrations: ['GeoGebra .ggb'],
};

test('系统功能文档由真实目录拼装，三段式提示词原样保留', () => {
  const docs = buildSystemFunctionDocs(catalog);
  assert.ok(docs.includes('## 动作命令（一句话生成行为蓝图）'));
  assert.ok(docs.includes('- 圆周运动'));
  assert.ok(docs.includes('- GeoGebra .ggb'));
  const bundle = buildAiPromptBundle('  做一个太阳系演示  ', '你是架构师', docs);
  assert.equal(bundle.userPrompt, '做一个太阳系演示');
  assert.equal(bundle.systemPrompt, '你是架构师');
  assert.equal(bundle.systemDocs, docs);
  const messages = toOpenAiMessages(bundle);
  assert.equal(messages.length, 2);
  assert.ok(messages[0].content.includes('你是架构师'));
  assert.ok(messages[0].content.includes('圆周运动'));
  assert.equal(messages[1].content, '做一个太阳系演示');
  assert.equal(buildAiPromptBundle('x', '', '').systemPrompt, DEFAULT_SYSTEM_PROMPT);
});

test('离线生成器产出 React / Vue 可编译项目并保留三段式提示词', async () => {
  const bundle = buildAiPromptBundle('做一个地球围绕太阳旋转的演示', DEFAULT_SYSTEM_PROMPT, buildSystemFunctionDocs(catalog));
  const react = await generateWithAi(bundle, 'react');
  assert.equal(react.provider, 'offline-template');
  assert.equal(react.bundle.systemDocs, bundle.systemDocs);
  assert.ok(react.files.some((file) => file.path === 'src/App.jsx' && file.content.includes('地球围绕太阳')));
  assert.ok(react.files.some((file) => file.path === 'vite.config.js' && file.content.includes('plugin-react')));
  const vue = generateOfflineProject(bundle, 'vue');
  assert.ok(vue.files.some((file) => file.path === 'src/App.vue' && file.content.includes('<script setup>')));
  assert.ok(vue.files.some((file) => file.path === 'vite.config.js' && file.content.includes('plugin-vue')));
});

test('AI 端点转发三部分内容并解析代码围栏 JSON', async () => {
  const bundle = buildAiPromptBundle('生成按钮', '系统提示', '系统文档');
  let captured: Record<string, unknown> = {};
  const fakeFetch = (async (_url: unknown, init: unknown) => {
    captured = JSON.parse((init as RequestInit).body as string);
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: '```json\n{"explanation":"ok","files":[{"path":"src/App.jsx","content":"export default () => null;"}]}\n```' } }],
      }),
    } as Response;
  }) as typeof fetch;
  const result = await generateWithAi(bundle, 'react', { endpoint: 'https://api.example.com/v1/chat/completions', apiKey: 'k', model: 'm' }, fakeFetch);
  assert.equal(result.provider, 'ai-endpoint');
  assert.deepEqual(captured.promptBundle, bundle);
  assert.equal((captured.messages as any[])[0].content, '系统提示\n\n系统文档');
  assert.equal((captured.messages as any[])[1].content, '生成按钮');
  assert.equal(result.files[0].path, 'src/App.jsx');
  assert.throws(() => parseGeneratedFiles({ files: [{ path: '../escape', content: 'x' }] }), /非法生成文件路径/);
});
