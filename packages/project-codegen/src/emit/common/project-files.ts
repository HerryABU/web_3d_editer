import { modeDescriptor, frameworkDescriptor, type ProjectMode, type UiFramework } from '@web3d/project-model';
import type { ViewportEngine } from '@web3d/scene-model';
import { escapeHtml } from './text.ts';

export interface ManifestContext {
  name: string;
  slug: string;
  mode: ProjectMode;
  framework: UiFramework;
  engine: ViewportEngine;
  useScene: boolean;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  licenses: Record<string, { version: string; license: string }>;
  whitelist: string[];
}

export function packageJsonText(ctx: ManifestContext): string {
  const manifest = {
    name: `web3d-${ctx.mode}-${ctx.slug}`.replace(/-+/g, '-'),
    version: '1.0.0',
    private: true,
    type: 'module',
    scripts: {
      dev: 'vite',
      build: 'tsc --noEmit && vite build',
      preview: 'vite preview',
    },
    dependencies: Object.fromEntries(Object.entries(ctx.dependencies).sort(([a], [b]) => a.localeCompare(b))),
    devDependencies: Object.fromEntries(Object.entries(ctx.devDependencies).sort(([a], [b]) => a.localeCompare(b))),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

export function licensesJsonText(ctx: ManifestContext): string {
  const document = {
    schemaVersion: 1,
    generatedBy: '@web3d/project-codegen',
    mode: ctx.mode,
    framework: ctx.framework,
    engine: ctx.engine,
    whitelist: ctx.whitelist,
    dependencies: ctx.licenses,
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}

export function tsconfigJsonText(framework: UiFramework): string {
  const compilerOptions: Record<string, unknown> = {
    target: 'ES2022',
    useDefineForClassFields: true,
    module: 'ESNext',
    moduleResolution: 'bundler',
    lib: ['ES2022', 'DOM', 'DOM.Iterable'],
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    isolatedModules: true,
    types: ['vite/client'],
  };
  if (framework === 'react') compilerOptions.jsx = 'react-jsx';
  return `${JSON.stringify({ compilerOptions, include: ['src'] }, null, 2)}\n`;
}

export function viteConfigText(framework: UiFramework): string {
  if (framework === 'vue') {
    return `import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  server: { host: '127.0.0.1', port: 5174 },
  build: { target: 'esnext' },
});
`;
  }
  return `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5174 },
  build: { target: 'esnext' },
});
`;
}

export function envDtsText(framework: UiFramework): string {
  const head = '/// <reference types="vite/client" />\n';
  if (framework !== 'vue') return head;
  return `${head}
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;
  export default component;
}
`;
}

export function indexHtmlText(ctx: ManifestContext): string {
  const canvas = ctx.useScene ? '\n    <canvas id="render-canvas"></canvas>' : '';
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(ctx.name)}</title>
  </head>
  <body>
    <div id="app"></div>${canvas}
    <script type="module" src="/src/${ctx.framework === 'react' ? 'main.tsx' : 'main.ts'}"></script>
  </body>
</html>
`;
}

export function readmeText(ctx: ManifestContext): string {
  const mode = modeDescriptor(ctx.mode);
  const framework = frameworkDescriptor(ctx.framework);
  const rows = Object.entries(ctx.licenses)
    .map(([name, meta]) => `| ${name} | ${meta.version} | ${meta.license} |`)
    .join('\n');
  const structure: Record<ProjectMode, string[]> = {
    project: [
      '`index.html`：页面入口与全屏 3D 画布',
      '`src/scene.ts`：由场景树 / 组件 / 行为蓝图编译得到的确定性 3D 场景代码',
      `\`src/App.${ctx.framework === 'react' ? 'tsx' : 'vue'}\`：${framework.label} 驱动的多页动态文本与导航`,
      '`src/content.ts`：页面、文本块、变量与项目元信息（唯一内容源）',
      '`src/dynamic.ts`：动态变量 store、自然书写公式求值、状态机文本（导出后仍可调变量）',
    ],
    demo: [
      '`index.html`：页面入口与全屏 3D 画布',
      '`src/scene.ts`：由场景树 / 组件 / 行为蓝图编译得到的确定性 3D 场景代码',
      `\`src/App.${ctx.framework === 'react' ? 'tsx' : 'vue'}\`：${framework.label} 驱动的叠加式小演示`,
      '`src/content.ts`：演示页文本块与动态变量（唯一内容源）',
      '`src/dynamic.ts`：动态变量 store、公式求值与状态机文本',
    ],
    game: [
      '`index.html`：页面入口',
      `\`src/App.${ctx.framework === 'react' ? 'tsx' : 'vue'}\`：${framework.label} 驱动的关卡选择、HUD 与结算界面`,
      '`src/game/entry.ts`：游戏入口定义（入口关卡 id / 下标，由编辑器「游戏入口」生成）',
      '`src/game/core.ts`：框架无关的关卡核心逻辑（移动 / 目标 / 计时 / 胜负）',
      '`src/game/runtime.ts`：双引擎 3D 游戏运行时（玩家移动、目标判定、计时与胜负）',
      '`src/game/GameStage.tsx` / `.vue`：关卡 HUD 与结算界面（多文件结构，按所选框架）',
      '`src/content.ts`：多关卡配置与任务简报（唯一内容源）',
    ],
    document: [
      '`index.html`：页面入口',
      `\`src/App.${ctx.framework === 'react' ? 'tsx' : 'vue'}\`：${framework.label} 驱动的幻灯片 / 文档双视图`,
      '`src/content.ts`：页面、文本框、公式与 3D 演示块（唯一内容源）',
      '`src/dynamic.ts`：动态变量 store、自然书写公式求值、状态机文本与 {变量} 插值',
    ],
  };
  const lines = structure[ctx.mode].map((item) => `- ${item}`).join('\n');
  const havokNote = ctx.engine === 'babylonjs' && ctx.mode !== 'game' && ctx.mode !== 'document'
    ? `\n> 说明：Babylon.js 物理场景需要 Havok wasm。安装依赖后执行：\n> \`mkdir -p public/vendor && cp node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm public/vendor/havok.wasm\`。\n`
    : '';
  return `# ${ctx.name}

由 **WEB 3D STUDIO** 生成的独立可运行项目。

- 项目模式：${mode.label}（${mode.english}） — ${mode.summary}
- 动态文本框架：${framework.label} ${framework.version}
- 3D 引擎：${ctx.engine === 'threejs' ? 'Three.js' : 'Babylon.js'}

## 启动

\`\`\`bash
npm install
npm run dev      # 开发预览 http://127.0.0.1:5174
npm run build    # 类型检查并构建到 dist/
npm run preview  # 预览构建产物
\`\`\`

## 目录结构

- \`package.json\` / \`vite.config.ts\` / \`tsconfig.json\`
${lines}
- \`licenses.json\`：依赖许可证清单（全部位于白名单内）
${havokNote}
## 依赖许可证

| 依赖 | 版本 | 许可证 |
| --- | --- | --- |
${rows}
`;
}
