/**
 * 桌面壳内嵌 Node.js + Vite 运行时：
 * 在 Electron 主进程（Node.js）中调用随安装包分发的 Vite / React / Vue 插件，
 * 把 AI 生成的 React / Vue 虚拟文件编译为可运行的 dist 产物。
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import type { UiFramework } from '@web3d/project-model';
import type { AiGeneratedFile } from '@web3d/ai-generation';

export interface CompiledProjectFile {
  path: string;
  content: string;
  /** 二进制文件以 base64 返回 */
  base64?: boolean;
}

export interface ViteCompileResult {
  ok: boolean;
  files: CompiledProjectFile[];
  logs: string[];
  durationMs: number;
}

/** 打包后取 resources/runtime，开发时取 staged runtime 或仓库 node_modules。 */
export function resolveNodeRuntimeRoot(
  resourcesPath = process.resourcesPath || '',
  cwd = process.cwd(),
): string {
  const packaged = join(resourcesPath, 'runtime');
  if (existsSync(join(packaged, 'package.json'))) return packaged;
  const staged = resolve(cwd, 'packages/desktop-shell/runtime');
  if (existsSync(join(staged, 'package.json'))) return staged;
  return resolve(cwd, 'node_modules');
}

function safeWrite(root: string, relativePath: string, content: string): void {
  const path = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!path || path.includes('..') || path.includes(':')) throw new Error(`非法生成文件路径：${relativePath}`);
  const target = resolve(root, path);
  if (!target.startsWith(root + sep)) throw new Error(`生成文件路径越界：${relativePath}`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content, 'utf-8');
}

function collectDist(root: string, distDir: string): CompiledProjectFile[] {
  const out: CompiledProjectFile[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else {
        const relative = full.slice(distDir.length + 1).replace(/\\/g, '/');
        const bytes = readFileSync(full);
        const isText = /\.(html|js|mjs|cjs|css|json|svg|txt|map)$/i.test(entry.name);
        out.push({ path: relative, content: isText ? bytes.toString('utf-8') : bytes.toString('base64'), ...(isText ? {} : { base64: true }) });
      }
    }
  };
  if (existsSync(distDir)) walk(distDir);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

function resolvePackageEntry(runtimeRoot: string, name: string): string {
  const packageDir = join(runtimeRoot, 'modules', name);
  const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf-8')) as {
    main?: string;
    exports?: Record<string, unknown> | string;
  };
  const dot = typeof manifest.exports === 'object' && manifest.exports ? manifest.exports['.'] : undefined;
  const entry = typeof dot === 'string' ? dot
    : (dot && typeof dot === 'object' ? ((dot as Record<string, unknown>).require || (dot as Record<string, unknown>).default) : undefined)
    || manifest.main || 'index.js';
  return join(packageDir, String(entry));
}

function pluginFactory(name: string, runtimeRoot: string): () => unknown {
  const req = createRequire(join(runtimeRoot, 'package.json'));
  const loaded = req(resolvePackageEntry(runtimeRoot, name)) as { default?: () => unknown } | (() => unknown);
  const factory = typeof loaded === 'function' ? loaded : loaded.default;
  if (typeof factory !== 'function') throw new Error(`内嵌插件不可用：${name}`);
  return factory as () => unknown;
}

/** 在临时目录落盘生成文件，调用内嵌 Vite 构建，返回 dist 文件与日志；失败时保留错误日志。 */
export async function compileGeneratedProject(
  files: readonly AiGeneratedFile[],
  framework: UiFramework,
  options: { runtimeRoot?: string } = {},
): Promise<ViteCompileResult> {
  const started = Date.now();
  const runtimeRoot = options.runtimeRoot ?? resolveNodeRuntimeRoot();
  const req = createRequire(join(runtimeRoot, 'package.json'));
  const vite = req(resolvePackageEntry(runtimeRoot, 'vite')) as {
    build: (config: Record<string, unknown>) => Promise<unknown>;
  };
  const pluginName = framework === 'vue' ? '@vitejs/plugin-vue' : '@vitejs/plugin-react';
  const root = mkdtempSync(join(tmpdir(), 'web3d-vite-'));
  const distDir = join(root, 'dist');
  const logs: string[] = [];
  try {
    if (files.length === 0) throw new Error('没有可编译的生成文件');
    for (const file of files) safeWrite(root, file.path, file.content);
    if (!existsSync(join(root, 'index.html'))) throw new Error('生成项目缺少 index.html');

    const alias: Record<string, string> = {};
    const addAlias = (name: string, target: string) => {
      const full = join(runtimeRoot, 'modules', target);
      if (existsSync(full)) alias[name] = full;
    };
    if (framework === 'vue') {
      addAlias('vue', 'vue/dist/vue.runtime.esm-bundler.js');
    } else {
      addAlias('react/jsx-runtime', 'react/jsx-runtime.js');
      addAlias('react-dom/client', 'react-dom/client.js');
      addAlias('react-dom', 'react-dom/index.js');
      addAlias('react', 'react/index.js');
    }

    await vite.build({
      root,
      configFile: false,
      logLevel: 'error',
      plugins: [pluginFactory(pluginName, runtimeRoot)()],
      resolve: { alias },
      build: {
        outDir: distDir,
        emptyOutDir: true,
        minify: false,
        // 内嵌运行时目录名为 modules（避开 .gitignore 的 node_modules 规则），需显式纳入 CJS 转换
        commonjsOptions: { include: [/modules/, /node_modules/] },
        rollupOptions: { input: join(root, 'index.html') },
      },
    });
    return { ok: true, files: collectDist(root, distDir), logs, durationMs: Date.now() - started };
  } catch (error) {
    logs.push(error instanceof Error ? error.message : String(error));
    return { ok: false, files: [], logs, durationMs: Date.now() - started };
  } finally {
    try { rmSync(root, { recursive: true, force: true }); } catch { /* 临时目录清理失败不阻塞返回 */ }
  }
}
