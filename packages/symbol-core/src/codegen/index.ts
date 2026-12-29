import { emitSymbolKernel, type SymbolCodegenOptions, type SymbolCodegenResult } from './emit.ts';

export { astFingerprint, collectVariables, emitSymbolKernel } from './emit.ts';
export type { SymbolCodegenOptions, SymbolCodegenResult, SymbolKernelLanguage } from './emit.ts';

export function emitCppKernel(source: string, options: SymbolCodegenOptions = {}): SymbolCodegenResult {
  return emitSymbolKernel(source, 'cpp', options);
}

export function emitRustKernel(source: string, options: SymbolCodegenOptions = {}): SymbolCodegenResult {
  return emitSymbolKernel(source, 'rust', options);
}

export function emitNodeKernel(source: string, options: SymbolCodegenOptions = {}): SymbolCodegenResult {
  return emitSymbolKernel(source, 'node', options);
}

/** 三端内核统一出口：同一 AST 生成 C++ / Rust / NodeJS 源码并校验指纹一致。 */
export function emitKernelBundle(source: string, options: SymbolCodegenOptions = {}): {
  canonical: string;
  fingerprint: string;
  astNodeCount: number;
  cpp: SymbolCodegenResult;
  rust: SymbolCodegenResult;
  node: SymbolCodegenResult;
} {
  const cpp = emitCppKernel(source, options);
  const rust = emitRustKernel(source, options);
  const node = emitNodeKernel(source, options);
  if (cpp.fingerprint !== rust.fingerprint || cpp.fingerprint !== node.fingerprint) {
    throw new Error('跨内核 AST 指纹不一致');
  }
  return { canonical: cpp.canonical, fingerprint: cpp.fingerprint, astNodeCount: cpp.astNodeCount, cpp, rust, node };
}
