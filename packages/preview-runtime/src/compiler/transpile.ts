import type { SourceMapEntry } from '@web3d/codegen-core';

/** 桌面壳原生编译桥：Rust 分析 + C++ 行索引 + Node.js 原生 esbuild（无 wasm）。 */
export interface NativeCompilerBridge {
  isDesktop?: boolean;
  compileSource?: (source: string) => Promise<{ js: string; lineCount: number; diagnostics?: string[] } | null>;
  bundleVirtual?: (
    files: Array<{ path: string; content: string }>,
    entry: string,
  ) => Promise<{ js: string; size: number; inputs: string[] } | null>;
}

export function nativeCompilerBridge(): NativeCompilerBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { web3dDesktop?: unknown }).web3dDesktop;
  if (!candidate || typeof candidate !== 'object') return null;
  return candidate as NativeCompilerBridge;
}

/** 兼容旧调用：原生内核无需初始化 wasm；保留空实现避免破坏调用方。 */
export async function initCompiler(): Promise<void> {
  // 桌面版走主进程原生编译内核，Node 测试直接调用原生 esbuild，均不需要 WebAssembly。
}

export interface CompileResult {
  js: string;
  lineCount: number;
  diagnostics?: string[];
}

export async function compileGeneratedCode(source: string): Promise<CompileResult> {
  const bridge = nativeCompilerBridge();
  if (bridge?.compileSource) {
    const compiled = await bridge.compileSource(source);
    if (!compiled) throw new Error('桌面原生编译内核未返回结果');
    return compiled;
  }
  if (typeof window !== 'undefined') {
    throw new Error('浏览器端需通过桌面原生编译内核（web3dDesktop.compileSource）转译代码');
  }
  const esbuild = await import('esbuild');
  const result = await esbuild.transform(source, {
    loader: 'ts',
    format: 'esm',
    target: 'es2022',
    sourcemap: 'inline',
  });
  return { js: result.code, lineCount: source.trimEnd().split('\n').length };
}

export interface MappedError {
  message: string;
  generatedLine: number | null;
  nodeId: string | null;
  stack: string;
}

export function mapRuntimeError(
  message: string,
  stack: string,
  sourceMap: SourceMapEntry[],
): MappedError {
  const match = stack.match(/<anonymous>:(\d+):(\d+)/) || stack.match(/main\.mjs:(\d+):(\d+)/);
  const generatedLine = match ? Number(match[1]) : null;
  let nodeId: string | null = null;
  if (generatedLine !== null) {
    const preceding = sourceMap.filter((entry) => entry.generatedLine <= generatedLine);
    nodeId = preceding.length ? preceding[preceding.length - 1].nodeId : null;
  }
  return { message, generatedLine, nodeId, stack };
}
