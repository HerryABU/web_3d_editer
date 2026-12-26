import * as esbuild from 'esbuild-wasm';
import type { SourceMapEntry } from '@web3d/codegen-core';

let initialized = false;

/**
 * 解析默认的 esbuild.wasm 地址：相对编辑器页面（dist/index.html 或 dev server 根）解析。
 * Vite 构建使用 base './'，桌面壳用 file:// 加载时绝对路径 '/vendor/…' 会指向磁盘根目录而失败。
 */
export function resolveCompilerWasmURL(baseURI: string): string {
  return new URL('./vendor/esbuild.wasm', baseURI).toString();
}

interface DesktopCompilerBridge {
  isDesktop?: boolean;
  readVendorWasm?: () => Promise<Uint8Array | ArrayBuffer | null>;
}

/** 只接受桌面壳 preload 注入且带 readVendorWasm() 的桥；普通浏览器返回 null。 */
function desktopCompilerBridge(): DesktopCompilerBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { web3dDesktop?: unknown }).web3dDesktop;
  if (!candidate || typeof candidate !== 'object') return null;
  const bridge = candidate as DesktopCompilerBridge;
  if (bridge.isDesktop !== true || typeof bridge.readVendorWasm !== 'function') return null;
  return bridge;
}

async function loadDesktopWasmModule(bridge: DesktopCompilerBridge): Promise<WebAssembly.Module | null> {
  try {
    const bytes = await bridge.readVendorWasm!();
    if (!bytes) return null;
    if (bytes instanceof ArrayBuffer) return await WebAssembly.compile(bytes);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return await WebAssembly.compile(copy);
  } catch {
    return null;
  }
}

/**
 * 初始化 esbuild 编译器：
 * - Node / 单测：直接加载原生 esbuild；
 * - 浏览器（http/https）：按页面相对路径加载 vendor/esbuild.wasm；
 * - 桌面壳（file://，fetch 不可用）：经桌面桥读取 wasm 字节并编译为 WebAssembly.Module 传入。
 */
export async function initCompiler(wasmURL?: string): Promise<void> {
  if (initialized) return;
  const inBrowser = typeof window !== 'undefined';
  if (!inBrowser) {
    await esbuild.initialize({});
    initialized = true;
    return;
  }
  const bridge = wasmURL ? null : desktopCompilerBridge();
  const wasmModule = bridge ? await loadDesktopWasmModule(bridge) : null;
  if (wasmModule) {
    // file:// 下 Blob Worker 被同源策略拦截，桌面桥路径在主线程运行 esbuild-wasm
    await esbuild.initialize({ wasmModule, worker: false });
  } else {
    await esbuild.initialize({ wasmURL: wasmURL ?? resolveCompilerWasmURL(document.baseURI) });
  }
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
