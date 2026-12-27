import { nativeCompilerBridge } from './transpile.ts';

export interface VirtualFile {
  path: string;
  content: string;
}

export interface BundleResult {
  /** 打包后的浏览器可执行 ESM（第三方裸依赖保持 external，由 importmap 提供） */
  js: string;
  /** UTF-8 字节数 */
  size: number;
  /** 实际参与打包的虚拟文件路径（按解析顺序首次出现） */
  inputs: string[];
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

type Loader = 'ts' | 'tsx' | 'jsx' | 'js' | 'json' | 'css';

function loaderFor(path: string): Loader {
  if (path.endsWith('.tsx')) return 'tsx';
  if (path.endsWith('.jsx')) return 'jsx';
  if (path.endsWith('.js') || path.endsWith('.mjs')) return 'js';
  if (path.endsWith('.json')) return 'json';
  if (path.endsWith('.css')) return 'css';
  return 'ts';
}

const RESOLVE_SUFFIXES = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];

function resolveRelative(importer: string, specifier: string, files: Map<string, VirtualFile>): string | null {
  const base = normalizePath(`${dirname(importer)}/${specifier}`);
  for (const suffix of RESOLVE_SUFFIXES) {
    const candidate = `${base}${suffix}`;
    if (files.has(candidate)) return candidate;
  }
  return null;
}

function deterministicInputs(files: Map<string, VirtualFile>, entry: string): string[] {
  const entryKey = normalizePath(entry);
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
  visit(entryKey);
  return ordered;
}

/**
 * 用 Rust/C++ 辅助 + Node.js 原生 esbuild 打包虚拟项目文件（不落盘，无 wasm）。
 * - 相对导入（省略扩展名、index.ts、../）在虚拟文件表内解析
 * - 裸模块（three / @babylonjs/core / react / vue 等）保持 external，由预览 importmap 或宿主提供
 * - 失败时抛出带缺失路径的错误，便于在控制台定位
 */
export async function bundleVirtualFiles(files: VirtualFile[], entry: string): Promise<BundleResult> {
  const bridge = nativeCompilerBridge();
  if (bridge?.bundleVirtual) {
    const bundled = await bridge.bundleVirtual(files, entry);
    if (!bundled) throw new Error('桌面原生打包内核未返回结果');
    return bundled;
  }
  if (typeof window !== 'undefined') {
    throw new Error('浏览器端需通过桌面原生编译内核（web3dDesktop.bundleVirtual）打包代码');
  }
  const esbuild = await import('esbuild');
  const table = new Map<string, VirtualFile>();
  for (const file of files) table.set(normalizePath(file.path), { ...file, path: normalizePath(file.path) });
  const entryKey = normalizePath(entry);
  if (!table.has(entryKey)) throw new Error(`Bundle entry not found: ${entryKey}`);

  const result = await esbuild.build({
    entryPoints: [entryKey],
    bundle: true,
    write: false,
    format: 'esm',
    target: 'es2022',
    logLevel: 'silent',
    plugins: [{
      name: 'web3d-virtual-fs',
      setup(build) {
        build.onResolve({ filter: /.*/ }, (args) => {
          if (args.kind === 'entry-point') return { path: entryKey, namespace: 'vfs' };
          const specifier = args.path;
          if (specifier.startsWith('.')) {
            const resolved = resolveRelative(args.importer, specifier, table);
            if (!resolved) {
              return { errors: [{ text: `Cannot resolve '${specifier}' from '${args.importer}' in virtual project files` }] };
            }
            return { path: resolved, namespace: 'vfs' };
          }
          return { path: specifier, external: true };
        });
        build.onLoad({ filter: /.*/, namespace: 'vfs' }, (args) => {
          const file = table.get(args.path);
          if (!file) return { errors: [{ text: `Missing virtual file: ${args.path}` }] };
          return { contents: file.content, loader: loaderFor(args.path) };
        });
      },
    }],
  });

  const output = result.outputFiles && result.outputFiles[0];
  if (!output) throw new Error('Native esbuild produced no output');
  const js = output.text;
  return {
    js,
    size: new TextEncoder().encode(js).length,
    inputs: deterministicInputs(table, entryKey),
  };
}
