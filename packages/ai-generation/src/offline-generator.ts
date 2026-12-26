import type { UiFramework } from '@web3d/project-model';
import type { AiGeneratedFile, AiGenerationResult, AiPromptBundle } from './types.ts';

function escapeJs(text: string): string {
  return JSON.stringify(text);
}

/** 无外部 AI 端点时的确定性生成器：产出可直接由内嵌 Vite 编译的 React / Vue 项目。 */
export function generateOfflineProject(bundle: AiPromptBundle, framework: UiFramework): AiGenerationResult {
  const title = bundle.userPrompt.split(/[\n。！？!?]/)[0]?.trim().slice(0, 40) || 'AI 生成页面';
  const isVue = framework === 'vue';
  const files: AiGeneratedFile[] = [
    {
      path: 'index.html',
      content: `<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${escapeJs(title).slice(1, -1)}</title></head><body><div id="app"></div><script type="module" src="/src/main.${isVue ? 'js' : 'jsx'}"></script></body></html>\n`,
    },
    {
      path: 'package.json',
      content: JSON.stringify({
        name: 'web3d-ai-generated', version: '0.1.0', private: true, type: 'module',
        dependencies: isVue ? { vue: '3.5.48' } : { react: '19.3.1', 'react-dom': '19.3.1' },
        devDependencies: { vite: '7.1.12' },
      }, null, 2) + '\n',
    },
    {
      path: 'vite.config.js',
      content: isVue
        ? "import { defineConfig } from 'vite';\nimport vue from '@vitejs/plugin-vue';\nexport default defineConfig({ plugins: [vue()] });\n"
        : "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\nexport default defineConfig({ plugins: [react()] });\n",
    },
    isVue ? {
      path: 'src/main.js',
      content: "import { createApp } from 'vue';\nimport App from './App.vue';\ncreateApp(App).mount('#app');\n",
    } : {
      path: 'src/main.jsx',
      content: "import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App.jsx';\ncreateRoot(document.getElementById('app')).render(<App />);\n",
    },
    isVue ? {
      path: 'src/App.vue',
      content: `<template>\n  <main class="ai-stage">\n    <h1>{{ title }}</h1>\n    <p>{{ prompt }}</p>\n    <p class="hint">由 Web3D Studio 离线生成器创建 · 可在「AI 生成」选项卡接入模型端点</p>\n  </main>\n</template>\n<script setup>\nconst title = ${escapeJs(title)};\nconst prompt = ${escapeJs(bundle.userPrompt)};\n</script>\n<style>\nbody { margin: 0; font-family: system-ui, sans-serif; }\n.ai-stage { min-height: 100vh; display: flex; flex-direction: column; justify-content: center; align-items: center; padding: 32px; background: #0f172a; color: #e2e8f0; }\n.ai-stage h1 { font-size: 32px; }\n.hint { color: #94a3b8; font-size: 13px; }\n</style>\n`,
    } : {
      path: 'src/App.jsx',
      content: `const title = ${escapeJs(title)};\nconst prompt = ${escapeJs(bundle.userPrompt)};\nexport default function App() {\n  return (\n    <main className="ai-stage">\n      <h1>{title}</h1>\n      <p>{prompt}</p>\n      <p className="hint">由 Web3D Studio 离线生成器创建 · 可在「AI 生成」选项卡接入模型端点</p>\n    </main>\n  );\n}\n`,
    },
    isVue ? { path: 'src/style.css', content: 'body { margin: 0; }\n' } : { path: 'src/style.css', content: 'body { margin: 0; }\n.ai-stage { min-height: 100vh; display: flex; flex-direction: column; justify-content: center; align-items: center; padding: 32px; background: #0f172a; color: #e2e8f0; }\n.hint { color: #94a3b8; font-size: 13px; }\n' },
  ];
  if (isVue) files[files.length - 3].content += "\nimport './style.css';\n";
  return {
    files,
    explanation: `已按 ${framework.toUpperCase()} 生成 ${files.length} 个文件（离线模板模式，三段式提示词已保留）。`,
    provider: 'offline-template',
    bundle,
    framework,
  };
}
