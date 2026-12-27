/**
 * 桌面壳内嵌 Node.js + Vite 运行时：
 * 安装包按目标系统/CPU 架构自带独立 Node 可执行程序（resources/runtime/node/<platform>-<arch>/node[.exe]）与 Vite 工具链
 * （resources/runtime/lib/node_modules 下含 vite、@vitejs/plugin-react、@vitejs/plugin-vue、esbuild、rollup 等）。
 * 「内嵌 Vite 编译」通过子进程启动内置 node.exe 执行 vite-worker.cjs，脱离 Electron 进程独立编译
 * React / Vue 项目为可运行的 dist 产物。
 */
import { spawn } from 'node:child_process';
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

export interface NodeRuntimeInfo {
  /** 启动编译子进程的 Node 可执行文件路径 */
  binary: string;
  /** 子进程内部报告的真实 process.execPath */
  execPath: string;
  version: string;
  /** 是否为独立 Node.js（非 Electron 内嵌 Node） */
  standalone: boolean;
  viteVersion?: string;
  pid?: number;
}

export interface ViteCompileResult {
  ok: boolean;
  files: CompiledProjectFile[];
  logs: string[];
  durationMs: number;
  nodeRuntime?: NodeRuntimeInfo;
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

/** 定位安装包自带的独立 node / node.exe；缺失时才回退当前进程（Electron Node 或系统 node）。 */
export function resolveNodeBinary(
  runtimeRoot: string,
  env: Record<string, string | undefined> = process.env,
): { binary: string; isElectronFallback: boolean } {
  const override = env.WEB3D_NODE_BINARY;
  if (override && existsSync(override)) return { binary: override, isElectronFallback: false };
  const name = process.platform === 'win32' ? 'node.exe' : 'node';
  const nodeRoot = join(runtimeRoot, 'node');
  const candidates = [join(nodeRoot, `${process.platform}-${process.arch}`, name)];
  // 兜底：同 OS 下唯一目录（如 universal 包或跨架构回退场景），仍按平台隔离避免拿错系统二进制
  try {
    if (existsSync(nodeRoot)) {
      for (const entry of readdirSync(nodeRoot).sort()) {
        if (entry.startsWith(`${process.platform}-`)) candidates.push(join(nodeRoot, entry, name));
      }
    }
  } catch { /* 目录不可读时继续回退 */ }
  const bundled = candidates.find((p) => existsSync(p));
  if (bundled) return { binary: bundled, isElectronFallback: false };
  return { binary: process.execPath, isElectronFallback: Boolean(process.versions.electron) };
}

function resolveWorkerScript(runtimeRoot: string): string {
  const candidates = [
    join(runtimeRoot, 'vite-worker.cjs'),
    resolve(process.cwd(), 'packages/desktop-shell/runtime/vite-worker.cjs'),
    resolve(process.cwd(), 'packages/desktop-shell/src/main/vite-worker.cjs'),
  ];
  const hit = candidates.find((p) => existsSync(p));
  if (!hit) throw new Error('未找到内嵌 Vite 构建脚本 vite-worker.cjs');
  return hit;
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

interface WorkerRunResult {
  ok: boolean;
  error?: string;
  exitCode: number;
  nodeInfo?: { execPath?: string; version?: string; standalone?: boolean; viteVersion?: string; pid?: number };
  outputTail?: string;
}

function runViteWorker(
  nodeBinary: string,
  isElectronFallback: boolean,
  workerPath: string,
  payloadPath: string,
  cwd: string,
): Promise<WorkerRunResult> {
  return new Promise((resolvePromise) => {
    const env: Record<string, string | undefined> = { ...process.env, NODE_ENV: 'production' };
    if (isElectronFallback) env.ELECTRON_RUN_AS_NODE = '1';
    else delete env.ELECTRON_RUN_AS_NODE;

    const child = spawn(nodeBinary, [workerPath, payloadPath], {
      cwd,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const onData = (chunk: Buffer) => {
      output = (output + chunk.toString('utf-8')).slice(-12000);
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);

    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      try { child.kill(); } catch { /* ignore */ }
      settled = true;
      resolvePromise({ ok: false, error: '内置 node.exe Vite 编译超时（180s）', exitCode: -1, outputTail: output });
    }, 180000);

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({ ok: false, error: `启动内置 Node 失败：${err.message}`, exitCode: -1, outputTail: output });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const resultFile = join(dirname(payloadPath), 'worker-result.json');
      if (existsSync(resultFile)) {
        try {
          const parsed = JSON.parse(readFileSync(resultFile, 'utf-8')) as Omit<WorkerRunResult, 'exitCode'>;
          resolvePromise({ ...parsed, exitCode: code ?? (parsed.ok ? 0 : 1), outputTail: output });
          return;
        } catch { /* 落入失败返回 */ }
      }
      resolvePromise({ ok: false, error: `内置 Node 子进程异常退出（code=${code}）`, exitCode: code ?? -1, outputTail: output });
    });
  });
}

/** 在临时目录落盘生成文件，启动内置 node.exe 子进程调用 Vite 构建，返回 dist 文件与运行环境信息。 */
export async function compileGeneratedProject(
  files: readonly AiGeneratedFile[],
  framework: UiFramework,
  options: { runtimeRoot?: string } = {},
): Promise<ViteCompileResult> {
  const started = Date.now();
  const runtimeRoot = options.runtimeRoot ?? resolveNodeRuntimeRoot();
  const tempRoot = mkdtempSync(join(tmpdir(), 'web3d-vite-'));
  const root = join(tempRoot, 'project');
  const distDir = join(root, 'dist');
  const logs: string[] = [];
  try {
    if (files.length === 0) throw new Error('没有可编译的生成文件');
    for (const file of files) safeWrite(root, file.path, file.content);
    if (!existsSync(join(root, 'index.html'))) throw new Error('生成项目缺少 index.html');

    const alias: Record<string, string> = {};
    const addAlias = (name: string, target: string) => {
      const full = join(runtimeRoot, 'lib', 'node_modules', target);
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

    const pluginName = framework === 'vue' ? '@vitejs/plugin-vue' : '@vitejs/plugin-react';
    const resultPath = join(tempRoot, 'worker-result.json');
    const payloadPath = join(tempRoot, 'payload.json');
    writeFileSync(payloadPath, JSON.stringify({
      runtimeRoot,
      root,
      distDir,
      framework,
      pluginName,
      alias,
      resultPath,
    }), 'utf-8');

    const workerPath = resolveWorkerScript(runtimeRoot);
    const { binary, isElectronFallback } = resolveNodeBinary(runtimeRoot);
    const run = await runViteWorker(binary, isElectronFallback, workerPath, payloadPath, root);
    const info = run.nodeInfo || {};
    const nodeRuntime: NodeRuntimeInfo = {
      binary,
      execPath: info.execPath || binary,
      version: info.version || '',
      standalone: Boolean(info.standalone),
      viteVersion: info.viteVersion,
      pid: info.pid,
    };

    if (run.ok) {
      return { ok: true, files: collectDist(root, distDir), logs, durationMs: Date.now() - started, nodeRuntime };
    }
    logs.push(run.error || 'Vite 构建失败');
    if (run.outputTail && run.outputTail.trim() && !logs.some((l) => l.includes(run.outputTail!.trim()))) {
      logs.push(run.outputTail.trim());
    }
    return { ok: false, files: [], logs, durationMs: Date.now() - started, nodeRuntime };
  } catch (error) {
    logs.push(error instanceof Error ? error.message : String(error));
    return { ok: false, files: [], logs, durationMs: Date.now() - started };
  } finally {
    try { rmSync(tempRoot, { recursive: true, force: true }); } catch { /* 临时目录清理失败不阻塞返回 */ }
  }
}
