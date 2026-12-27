import type { CodeTokenizeResult } from '../code/types.ts';
import type { EmitHtmlAstResult } from '../code/fallback-codegen.ts';
import type { NativeHtmlTagScan } from '../types.ts';

/**
 * WASM 内核运行时（用户处理模式专用）：在浏览器本地执行 Rust 词法器与 C++ 代码生成/标签扫描。
 * 本模块不依赖 DOM 与 node:*，字节加载由 WasmBinaryLoader 注入：
 * - 浏览器：fetch(`${serverBaseUrl}/wasm/rust-core.wasm`) 与 cpp-render.wasm；
 * - Node 单元测试：直接 fs.readFileSync 本地 .wasm 文件验证与 .node 的一致性。
 */

export type WasmBinaryLoader = () => Promise<{ rust: Uint8Array; cpp: Uint8Array }>;

export interface WasmLayerReport {
  name: string;
  version: string | null;
  loaded: boolean;
  language: string;
  error?: string;
}

export interface WasmRuntime {
  readonly kind: 'wasm';
  codeTokenize(source: string, language: string, maxTokens?: number): CodeTokenizeResult;
  emitHtmlAst(dtoJson: string, optionsJson: string): EmitHtmlAstResult;
  emitTokens(source: string, tokens: Uint32Array, mode?: number): string;
  applySourcePatches(source: string, patches: Array<{ start: number; end: number; text: string }>): string;
  htmlTagScan(source: string): NativeHtmlTagScan;
  htmlAstIndex(source: string): unknown;
  utf8Valid(text: string): boolean;
  describe(): WasmLayerReport[];
}

interface RustWasmExports {
  memory: WebAssembly.Memory;
  rust_alloc(size: number): number;
  rust_dealloc(ptr: number, size: number): void;
  rust_out_ptr(): number;
  rust_code_tokenize(ptr: number, len: number): number;
  rust_html_ast_index(ptr: number, len: number): number;
  rust_wasm_abi(): number;
}

interface CppWasmExports {
  memory: WebAssembly.Memory;
  _initialize(): void;
  cpp_alloc(size: number): number;
  cpp_free(ptr: number, size: number): void;
  cpp_out_ptr(): number;
  cpp_emit_html_ast(ptr: number, len: number): number;
  cpp_emit_tokens(ptr: number, len: number): number;
  cpp_apply_patches(ptr: number, len: number): number;
  cpp_html_tag_scan(ptr: number, len: number): number;
  cpp_wasm_abi(): number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeUtf8(s: string): Uint8Array {
  return encoder.encode(s);
}

function decodeUtf8(b: Uint8Array): string {
  return decoder.decode(b);
}

/** 序列化 Rust 词法输入帧：[u32 langLen][lang][u32 maxTokens][u32 srcLen][src] */
function encodeTokenizeInput(source: string, language: string, maxTokens: number): Uint8Array {
  const langB = encodeUtf8(language);
  const srcB = encodeUtf8(source);
  const buf = new Uint8Array(12 + langB.length + srcB.length);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, langB.length, true);
  buf.set(langB, 4);
  dv.setUint32(4 + langB.length, maxTokens, true);
  dv.setUint32(8 + langB.length, srcB.length, true);
  buf.set(srcB, 12 + langB.length);
  return buf;
}

function encodeHtmlAstInput(dtoJson: string, optionsJson: string): Uint8Array {
  const dtoB = encodeUtf8(dtoJson);
  const optB = encodeUtf8(optionsJson);
  const buf = new Uint8Array(8 + dtoB.length + optB.length);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, dtoB.length, true);
  buf.set(dtoB, 4);
  dv.setUint32(4 + dtoB.length, optB.length, true);
  buf.set(optB, 8 + dtoB.length);
  return buf;
}

function encodeTokensInput(source: string, tokens: Uint32Array, mode: number): Uint8Array {
  const srcB = encodeUtf8(source);
  const tokBytes = new Uint8Array(tokens.buffer, tokens.byteOffset, tokens.byteLength);
  const buf = new Uint8Array(8 + srcB.length + tokBytes.length);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, mode, true);
  dv.setUint32(4, srcB.length, true);
  buf.set(srcB, 8);
  buf.set(tokBytes, 8 + srcB.length);
  return buf;
}

function encodePatchesInput(source: string, patchesJson: string): Uint8Array {
  const srcB = encodeUtf8(source);
  const pB = encodeUtf8(patchesJson);
  const buf = new Uint8Array(4 + srcB.length + pB.length);
  new DataView(buf.buffer).setUint32(0, srcB.length, true);
  buf.set(srcB, 4);
  buf.set(pB, 4 + srcB.length);
  return buf;
}

/** 解码 Rust 词法输出帧（128 字节头 + 7 个 u32 数组）。 */
export function decodeRustTokenizeFrame(frame: Uint8Array): CodeTokenizeResult {
  if (frame.byteLength < 128) throw new Error('rust wasm 输出帧长度不足');
  const dv = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  const magic = dv.getUint32(0, true);
  if (magic !== 0x54535552) throw new Error(`rust wasm 输出 magic 不匹配: 0x${magic.toString(16)}`);
  const tokenCount = dv.getUint32(4, true);
  const lineCount = dv.getUint32(8, true);
  const truncated = dv.getUint32(12, true) !== 0;
  const elapsedMs = dv.getFloat64(16, true);
  const readArr = (i: number): Uint32Array => {
    const off = dv.getUint32(32 + i * 8, true);
    const len = dv.getUint32(36 + i * 8, true);
    if (off + len * 4 > frame.byteLength) throw new Error('rust wasm 数组偏移越界');
    return new Uint32Array(frame.buffer, frame.byteOffset + off, len).slice();
  };
  return {
    tokens: readArr(0),
    lineStarts: readArr(1),
    brackets: readArr(2),
    unmatched: readArr(3),
    tagPairs: readArr(4),
    folds: readArr(5),
    kindCounts: readArr(6),
    tokenCount,
    lineCount,
    truncated,
    elapsedMs,
  };
}

let defaultRuntimePromise: Promise<WasmRuntime> | null = null;

/** 加载并实例化两个 WASM 内核（带并发去重缓存）。 */
export function createWasmRuntime(loader: WasmBinaryLoader): Promise<WasmRuntime> {
  return (async () => {
    const { rust: rustBytes, cpp: cppBytes } = await loader();

    const rustRes = await WebAssembly.instantiate(
      rustBytes as unknown as BufferSource,
      { web3d_env: { web3d_now_ms: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) } },
    );
    const rust = rustRes.instance.exports as unknown as RustWasmExports;

    const cppRes = await WebAssembly.instantiate(
      cppBytes as unknown as BufferSource,
      { env: { emscripten_notify_memory_growth: () => { /* STANDALONE_WASM 空回调 */ } } },
    );
    const cpp = cppRes.instance.exports as unknown as CppWasmExports;
    cpp._initialize();

    if (rust.rust_wasm_abi() !== 1 || cpp.cpp_wasm_abi() !== 1) {
      throw new Error('WASM 内核 ABI 版本不兼容');
    }

    function rustCallBytes(input: Uint8Array, call: (ptr: number, len: number) => number): Uint8Array {
      const p = rust.rust_alloc(input.length);
      if (!p) throw new Error('rust wasm 内存分配失败');
      try {
        new Uint8Array(rust.memory.buffer).set(input, p);
        const outLen = call(p, input.length);
        return new Uint8Array(rust.memory.buffer, rust.rust_out_ptr(), outLen).slice();
      } finally {
        rust.rust_dealloc(p, input.length);
      }
    }

    function cppCallBytes(input: Uint8Array, call: (ptr: number, len: number) => number): Uint8Array {
      const p = cpp.cpp_alloc(input.length);
      if (!p) throw new Error('cpp wasm 内存分配失败');
      try {
        new Uint8Array(cpp.memory.buffer).set(input, p);
        const outLen = call(p, input.length);
        return new Uint8Array(cpp.memory.buffer, cpp.cpp_out_ptr(), outLen).slice();
      } finally {
        cpp.cpp_free(p, input.length);
      }
    }

    function parseTaggedJson(bytes: Uint8Array): { status: number; text: string } {
      if (bytes.length === 0) return { status: 1, text: 'wasm 空输出' };
      return { status: bytes[0], text: decodeUtf8(bytes.subarray(1)) };
    }

    return {
      kind: 'wasm',
      codeTokenize(source, language, maxTokens) {
        if (typeof source !== 'string') throw new TypeError('codeTokenize 需要字符串源码');
        const input = encodeTokenizeInput(source, language || 'auto', Math.max(0, Math.floor(maxTokens || 0)));
        const frame = rustCallBytes(input, (p, l) => rust.rust_code_tokenize(p, l));
        return decodeRustTokenizeFrame(frame);
      },
      emitHtmlAst(dtoJson, optionsJson) {
        const out = cppCallBytes(encodeHtmlAstInput(dtoJson, optionsJson), (p, l) => cpp.cpp_emit_html_ast(p, l));
        const parsed = JSON.parse(decodeUtf8(out)) as EmitHtmlAstResult & { error?: string };
        if (parsed && parsed.error) throw new Error(`cpp wasm emitHtmlAst: ${parsed.error}`);
        return { ...parsed, engine: parsed.engine || 'cpp-wasm' };
      },
      emitTokens(source, tokens, mode = 0) {
        const m = mode === 1 || mode === 2 ? mode : 0;
        const { status, text } = parseTaggedJson(cppCallBytes(encodeTokensInput(source, tokens, m), (p, l) => cpp.cpp_emit_tokens(p, l)));
        if (status !== 0) throw new Error(`cpp wasm emitTokens: ${text}`);
        return text;
      },
      applySourcePatches(source, patches) {
        const { status, text } = parseTaggedJson(cppCallBytes(encodePatchesInput(source, JSON.stringify(patches || [])), (p, l) => cpp.cpp_apply_patches(p, l)));
        if (status !== 0) throw new Error(`cpp wasm applyPatches: ${text}`);
        return text;
      },
      htmlTagScan(source) {
        return JSON.parse(decodeUtf8(cppCallBytes(encodeUtf8(source), (p, l) => cpp.cpp_html_tag_scan(p, l)))) as NativeHtmlTagScan;
      },
      htmlAstIndex(source) {
        return JSON.parse(decodeUtf8(rustCallBytes(encodeUtf8(source), (p, l) => rust.rust_html_ast_index(p, l))));
      },
      utf8Valid(text) {
        const bytes = encodeUtf8(text);
        try {
          new TextDecoder('utf-8', { fatal: true }).decode(bytes);
          return true;
        } catch {
          return false;
        }
      },
      describe(): WasmLayerReport[] {
        return [
          { name: 'rust-wasm', version: '0.5.0-wasm', loaded: true, language: 'rust' },
          { name: 'cpp-wasm', version: '0.4.0-wasm', loaded: true, language: 'cpp' },
        ];
      },
    } satisfies WasmRuntime;
  })();
}

/** 浏览器环境共享单例：从 baseUrl 下的 /wasm/ 拉取两个 .wasm 文件。 */
export function getBrowserWasmRuntime(resolveBaseUrl: () => string): Promise<WasmRuntime> {
  if (!defaultRuntimePromise) {
    defaultRuntimePromise = createWasmRuntime(async () => {
      const base = resolveBaseUrl().replace(/\/+$/, '');
      const fetchBytes = async (name: string): Promise<Uint8Array> => {
        const res = await fetch(`${base}/wasm/${name}`);
        if (!res.ok) throw new Error(`下载 ${name} 失败: HTTP ${res.status} (${base})`);
        return new Uint8Array(await res.arrayBuffer());
      };
      const [rust, cpp] = await Promise.all([fetchBytes('rust-core.wasm'), fetchBytes('cpp-render.wasm')]);
      return { rust, cpp };
    }).catch((err) => {
      defaultRuntimePromise = null;
      throw err;
    });
  }
  return defaultRuntimePromise;
}
