/**
 * 编辑器原生编译内核（Rust + C++ + 内嵌 Node.js 原生 esbuild，零 wasm）：
 * - Rust analyzeCode：import / export / 符号 / 括号诊断
 * - C++ utf8Valid + sourceLineIndex：源码字节校验与行号映射
 * - Node.js 原生 esbuild：TS/JS 转译与虚拟文件打包（非 esbuild-wasm）
 */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { NativeRuntime } from '../../../native-bridge/src/index.ts';
import type { EsbuildLike } from './esbuild-types.ts';
import { resolveEmbeddedModule } from './node-modules.ts';
import { resolveNodeRuntimeRoot } from './vite-runtime.ts';

export interface NativeCompileResult {
  js: string;
  lineCount: number;
  imports: string[];
  exports: string[];
  symbols: string[];
  diagnostics: string[];
  nativeLayers: string[];
}

export interface NativeBundleResult {
  js: string;
  size: number;
  inputs: string[];
  diagnostics: string[];
  nativeLayers: string[];
}

export interface VirtualSourceFile {
  path: string;
  content: string;
}

function loadEsbuild(runtimeRoot: string): EsbuildLike {
  const created = createRequireSafe(runtimeRoot);
  return created(resolveEmbeddedModule(runtimeRoot, 'esbuild')) as EsbuildLike;
}

function createRequireSafe(runtimeRoot: string): NodeRequire {
  // 用运行时目录的 package.json 作为解析起点
  const req = createRequire(join(runtimeRoot, 'package.json'));
  return req as NodeRequire;
}

function normalizePath(path: string): string {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}

function dirname(path: string): string {
  const parts = normalizePath(path).split('/');
  parts.pop();
  return parts.join('/');
}

function loaderFor(path: string): 'ts' | 'tsx' | 'jsx' | 'js' | 'json' | 'css' {
  if (path.endsWith('.tsx')) return 'tsx';
  if (path.endsWith('.jsx')) return 'jsx';
  if (path.endsWith('.js') || path.endsWith('.mjs')) return 'js';
  if (path.endsWith('.json')) return 'json';
  if (path.endsWith('.css')) return 'css';
  return 'ts';
}

const RESOLVE_SUFFIXES = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];

function resolveRelative(importer: string, specifier: string, files: Map<string, VirtualSourceFile>): string | null {
  const base = normalizePath(`${dirname(importer)}/${specifier}`);
  for (const suffix of RESOLVE_SUFFIXES) {
    const candidate = `${base}${suffix}`;
    if (files.has(candidate)) return candidate;
  }
  return null;
}

function deterministicInputs(files: Map<string, VirtualSourceFile>, entry: string): string[] {
  const ordered: string[] = [];
  const visit = (path: string) => {
    if (ordered.includes(path)) return;
    const file = files.get(path);
    if (!file) return;
    ordered.push(path);
    const pattern = /(?:from\s+|import\s*)['"](\.[^'"]+)['"]/g;
    for (const match of file.content.matchAll(pattern)) {
      const resolved = resolveRelative(path, match[1], files);
      if (resolved) visit(resolved);
    }
  };
  visit(normalizePath(entry));
  return ordered;
}

function layerSummary(runtime: NativeRuntime): string[] {
  return runtime.describe().map((layer) => `${layer.name}=${layer.loaded ? (layer.version || 'loaded') : 'fallback'}`);
}

/** Rust + C++ 前置校验与分析 + Node 原生 esbuild 转译 TypeScript。 */
export async function compileSourceNative(
  source: string,
  runtime: NativeRuntime,
  options: { runtimeRoot?: string } = {},
): Promise<NativeCompileResult> {
  const utf8Ok = runtime.utf8Valid(source);
  if (!utf8Ok) throw new Error('源码 UTF-8 校验失败');
  const lineOffsets = runtime.sourceLineIndex(source);
  const analysis = runtime.analyzeCode(source);
  const esbuild = loadEsbuild(options.runtimeRoot ?? resolveNodeRuntimeRoot());
  const transformed = await esbuild.transform(source, {
    loader: 'ts',
    format: 'esm',
    target: 'es2022',
    sourcemap: 'inline',
  });
  return {
    js: transformed.code,
    lineCount: Math.max(0, lineOffsets.length - 2),
    imports: analysis.imports,
    exports: analysis.exports,
    symbols: analysis.symbols,
    diagnostics: analysis.diagnostics,
    nativeLayers: layerSummary(runtime),
  };
}

/** Rust + C++ 前置校验与分析 + Node 原生 esbuild 虚拟文件打包。 */
export async function bundleVirtualNative(
  files: readonly VirtualSourceFile[],
  entry: string,
  runtime: NativeRuntime,
  options: { runtimeRoot?: string } = {},
): Promise<NativeBundleResult> {
  const table = new Map<string, VirtualSourceFile>();
  for (const file of files) {
    if (!runtime.utf8Valid(file.content)) throw new Error(`源码 UTF-8 校验失败：${file.path}`);
    const path = normalizePath(file.path);
    table.set(path, { path, content: file.content });
  }
  const entryKey = normalizePath(entry);
  const entryFile = table.get(entryKey);
  if (!entryFile) throw new Error(`Bundle entry not found: ${entryKey}`);
  const analysis = runtime.analyzeCode(entryFile.content);
  runtime.sourceLineIndex(entryFile.content);
  const esbuild = loadEsbuild(options.runtimeRoot ?? resolveNodeRuntimeRoot());
  const result = await esbuild.build({
    entryPoints: [entryKey],
    bundle: true,
    write: false,
    format: 'esm',
    target: 'es2022',
    logLevel: 'silent',
    plugins: [{
      name: 'web3d-native-vfs',
      setup(build) {
        build.onResolve({ filter: /.*/ }, (args) => {
          if (args.kind === 'entry-point') return { path: entryKey, namespace: 'vfs' };
          if (args.path.startsWith('.')) {
            const resolved = resolveRelative(args.importer, args.path, table);
            if (!resolved) return { errors: [{ text: `Cannot resolve '${args.path}' from '${args.importer}'` }] };
            return { path: resolved, namespace: 'vfs' };
          }
          return { path: args.path, external: true };
        });
        build.onLoad({ filter: /.*/, namespace: 'vfs' }, (args) => {
          const file = table.get(args.path);
          if (!file) return { errors: [{ text: `Missing virtual file: ${args.path}` }] };
          return { contents: file.content, loader: loaderFor(args.path) };
        });
      },
    }],
  });
  const output = result.outputFiles?.[0];
  if (!output) throw new Error('Native esbuild produced no output');
  return {
    js: output.text,
    size: new TextEncoder().encode(output.text).length,
    inputs: deterministicInputs(table, entryKey),
    diagnostics: analysis.diagnostics,
    nativeLayers: layerSummary(runtime),
  };
}
