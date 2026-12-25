import * as esbuild from 'esbuild-wasm';
import type { SourceMapEntry } from '@web3d/codegen-core';

let initialized = false;

export async function initCompiler(wasmURL = '/vendor/esbuild.wasm'): Promise<void> {
  if (initialized) return;
  const inBrowser = typeof window !== 'undefined';
  await esbuild.initialize(inBrowser ? { wasmURL } : {});
  initialized = true;
}

export interface CompileResult {
  js: string;
  lineCount: number;
}

export async function compileGeneratedCode(source: string): Promise<CompileResult> {
  if (!initialized) await initCompiler();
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
