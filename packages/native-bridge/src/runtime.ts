import {
  downsampleRgbaFallback,
  fnv1a64HexFallback,
  searchFilesFallback,
  searchTextFallback,
  validateDownsampleInput,
} from './fallback.ts';
import {
  NATIVE_LAYER_NAMES,
  loadNativeLayer,
  toLayerReport,
  type LoadNativeOptions,
  type LoadedNativeLayer,
} from './loader.ts';
import { analyzeCodeFallback, ggbScriptScanFallback, ggbZipIndexFallback, inflateRawFallback, sourceLineIndexFallback, utf8ValidFallback, zipCrc32Fallback } from './ggb/index.ts';
import type { CodeAnalysis, GgbScriptHit, ZipIndexEntry } from './ggb/index.ts';
import { applySourcePatchesFallback, htmlAstIndexFallback, htmlTagScanFallback } from './ast/fallback.ts';
import { codeTokenizeFallback } from './code/fallback-lexer.ts';
import { emitHtmlAstFallback, emitTokensFallback } from './code/fallback-codegen.ts';
import type { CodeTokenizeResult } from './code/types.ts';
import type { EmitHtmlAstResult } from './code/fallback-codegen.ts';
import type {
  CppRenderNativeModule,
  NativeHtmlAstIndex,
  NativeHtmlTagScan,
  NativeLayerName,
  NativeLayerReport,
  NativeRuntime,
  RustCoreNativeModule,
  SearchFile,
  SearchHit,
  SearchOptions,
} from './types.ts';

export interface NativeRuntimeOptions {
  /** 强制只走 TS 回退（诊断 / 无原生二进制环境），仍返回完整状态报告 */
  forceFallback?: boolean;
  loader?: LoadNativeOptions;
}

const DEFAULT_MAX_HITS_PER_FILE = 20;

function assertSearchArgs(query: string, options: SearchOptions): { caseSensitive: boolean; limit: number } {
  if (typeof query !== 'string') throw new TypeError('query 必须是字符串');
  const caseSensitive = options.caseSensitive === true;
  const limit = options.maxHitsPerFile ?? DEFAULT_MAX_HITS_PER_FILE;
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('maxHitsPerFile 必须是正整数');
  return { caseSensitive, limit };
}

/**
 * 创建原生运行时：优先调用 Rust / C++ 扩展，缺失、加载失败或调用抛错时自动回退到纯 TS 实现。
 * 只在主进程或 utilityProcess 中使用（不要在渲染进程 / Web Worker 里加载 .node）。
 */
export function createNativeRuntime(options: NativeRuntimeOptions = {}): NativeRuntime {
  const layers = new Map<NativeLayerName, LoadedNativeLayer>();
  for (const name of NATIVE_LAYER_NAMES) {
    layers.set(name, loadNativeLayer(name, { ...options.loader, enabled: options.forceFallback ? false : options.loader?.enabled }));
  }

  const layer = (name: NativeLayerName): LoadedNativeLayer => layers.get(name) as LoadedNativeLayer;

  function markUnavailable(name: NativeLayerName, error: unknown): void {
    const current = layer(name);
    const message = error instanceof Error ? error.message : String(error);
    current.loaded = false;
    current.error = `原生调用失败，已回退 TS：${message}`;
    current.module = null;
  }

  function describe(): NativeLayerReport[] {
    return NATIVE_LAYER_NAMES.map((name) => toLayerReport(layer(name)));
  }

  function hashText(input: string): string {
    if (typeof input !== 'string') throw new TypeError('hashText 输入必须是字符串');
    const rust = layer('rust-core');
    if (rust.loaded && rust.module) {
      try {
        return (rust.module as RustCoreNativeModule).fnv1a64Hex(input);
      } catch (error) {
        markUnavailable('rust-core', error);
      }
    }
    return fnv1a64HexFallback(input);
  }

  function search(files: readonly SearchFile[], query: string, searchOptions: SearchOptions = {}): SearchHit[] {
    const { caseSensitive, limit } = assertSearchArgs(query, searchOptions);
    if (!query) return [];
    const rust = layer('rust-core');
    if (rust.loaded && rust.module) {
      try {
        const hits: SearchHit[] = [];
        for (const file of files) {
          const found = (rust.module as RustCoreNativeModule)
            .searchText(file.text, query, caseSensitive)
            .slice(0, limit);
          for (const hit of found) {
            hits.push({ path: file.path, line: hit.line, column: hit.column, preview: hit.preview });
          }
        }
        return hits;
      } catch (error) {
        markUnavailable('rust-core', error);
      }
    }
    return searchFilesFallback(files, query, { caseSensitive, maxHitsPerFile: limit });
  }

  function downsampleRgba(
    width: number,
    height: number,
    pixels: Uint8Array,
    targetWidth: number,
    targetHeight: number,
  ): Uint8Array {
    validateDownsampleInput({ width, height, pixels, targetWidth, targetHeight });
    const cpp = layer('cpp-render');
    if (cpp.loaded && cpp.module) {
      try {
        const result = (cpp.module as CppRenderNativeModule).downsampleRgba(width, height, pixels, targetWidth, targetHeight);
        if (result instanceof Uint8Array && result.length === targetWidth * targetHeight * 4) {
          return result;
        }
        throw new Error('downsampleRgba 返回值不是预期长度的 Uint8Array');
      } catch (error) {
        markUnavailable('cpp-render', error);
      }
    }
    return downsampleRgbaFallback(width, height, pixels, targetWidth, targetHeight);
  }

  function ggbZipIndex(bytes: Uint8Array): ZipIndexEntry[] {
    if (!(bytes instanceof Uint8Array)) throw new TypeError('ggbZipIndex 输入必须是 Uint8Array');
    const rust = layer('rust-core');
    if (rust.loaded && rust.module && typeof (rust.module as RustCoreNativeModule).ggbZipIndex === 'function') {
      try {
        return (rust.module as RustCoreNativeModule).ggbZipIndex!(bytes);
      } catch (error) {
        markUnavailable('rust-core', error);
      }
    }
    return ggbZipIndexFallback(bytes);
  }

  function ggbScriptScan(xml: string): GgbScriptHit[] {
    if (typeof xml !== 'string') throw new TypeError('ggbScriptScan 输入必须是字符串');
    const rust = layer('rust-core');
    if (rust.loaded && rust.module && typeof (rust.module as RustCoreNativeModule).ggbScriptScan === 'function') {
      try {
        return (rust.module as RustCoreNativeModule).ggbScriptScan!(xml);
      } catch (error) {
        markUnavailable('rust-core', error);
      }
    }
    return ggbScriptScanFallback(xml);
  }

  async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
    if (!(bytes instanceof Uint8Array)) throw new TypeError('inflateRaw 输入必须是 Uint8Array');
    const cpp = layer('cpp-render');
    if (cpp.loaded && cpp.module && typeof (cpp.module as CppRenderNativeModule).inflateRaw === 'function') {
      try {
        return (cpp.module as CppRenderNativeModule).inflateRaw!(bytes);
      } catch (error) {
        markUnavailable('cpp-render', error);
      }
    }
    return inflateRawFallback(bytes);
  }

  function zipCrc32(bytes: Uint8Array): number {
    if (!(bytes instanceof Uint8Array)) throw new TypeError('zipCrc32 输入必须是 Uint8Array');
    const cpp = layer('cpp-render');
    if (cpp.loaded && cpp.module && typeof (cpp.module as CppRenderNativeModule).zipCrc32 === 'function') {
      try {
        return (cpp.module as CppRenderNativeModule).zipCrc32!(bytes);
      } catch (error) {
        markUnavailable('cpp-render', error);
      }
    }
    return zipCrc32Fallback(bytes);
  }

  function analyzeCode(source: string): CodeAnalysis {
    if (typeof source !== 'string') throw new TypeError('analyzeCode 输入必须是字符串');
    const rust = layer('rust-core');
    if (rust.loaded && rust.module && typeof (rust.module as RustCoreNativeModule).analyzeCode === 'function') {
      try {
        return (rust.module as RustCoreNativeModule).analyzeCode!(source);
      } catch (error) {
        markUnavailable('rust-core', error);
      }
    }
    return analyzeCodeFallback(source);
  }

  function sourceLineIndex(text: string): Uint32Array {
    if (typeof text !== 'string') throw new TypeError('sourceLineIndex 输入必须是字符串');
    const cpp = layer('cpp-render');
    if (cpp.loaded && cpp.module && typeof (cpp.module as CppRenderNativeModule).sourceLineIndex === 'function') {
      try {
        return (cpp.module as CppRenderNativeModule).sourceLineIndex!(text);
      } catch (error) {
        markUnavailable('cpp-render', error);
      }
    }
    return sourceLineIndexFallback(text);
  }

  function utf8Valid(text: string): boolean {
    if (typeof text !== 'string') throw new TypeError('utf8Valid 输入必须是字符串');
    const cpp = layer('cpp-render');
    if (cpp.loaded && cpp.module && typeof (cpp.module as CppRenderNativeModule).utf8Valid === 'function') {
      try {
        return (cpp.module as CppRenderNativeModule).utf8Valid!(text);
      } catch (error) {
        markUnavailable('cpp-render', error);
      }
    }
    return utf8ValidFallback(text);
  }

  function htmlAstIndex(source: string): NativeHtmlAstIndex {
    if (typeof source !== 'string') throw new TypeError('htmlAstIndex 输入必须是字符串');
    const rust = layer('rust-core');
    if (rust.loaded && rust.module && typeof (rust.module as RustCoreNativeModule).htmlAstIndex === 'function') {
      try {
        return JSON.parse((rust.module as RustCoreNativeModule).htmlAstIndex!(source)) as NativeHtmlAstIndex;
      } catch (error) {
        markUnavailable('rust-core', error);
      }
    }
    return htmlAstIndexFallback(source);
  }

  function applySourcePatches(
    source: string,
    patches: Array<{ start: number; end: number; text: string }>,
  ): string {
    if (typeof source !== 'string' || !Array.isArray(patches)) throw new TypeError('applySourcePatches 参数无效');
    const cpp = layer('cpp-render');
    if (cpp.loaded && cpp.module && typeof (cpp.module as CppRenderNativeModule).applySourcePatches === 'function') {
      try {
        return (cpp.module as CppRenderNativeModule).applySourcePatches!(source, JSON.stringify(patches));
      } catch (error) {
        markUnavailable('cpp-render', error);
      }
    }
    return applySourcePatchesFallback(source, patches);
  }

  function htmlTagScan(source: string): NativeHtmlTagScan {
    if (typeof source !== 'string') throw new TypeError('htmlTagScan 输入必须是字符串');
    const cpp = layer('cpp-render');
    if (cpp.loaded && cpp.module && typeof (cpp.module as CppRenderNativeModule).htmlTagScan === 'function') {
      try {
        return JSON.parse((cpp.module as CppRenderNativeModule).htmlTagScan!(source)) as NativeHtmlTagScan;
      } catch (error) {
        markUnavailable('cpp-render', error);
      }
    }
    return htmlTagScanFallback(source);
  }

  function codeTokenize(source: string, language: string, maxTokens?: number): CodeTokenizeResult {
    if (typeof source !== 'string') throw new TypeError('codeTokenize 输入必须是字符串');
    const limit = maxTokens === undefined ? 600_000 : maxTokens;
    if (!Number.isInteger(limit) || limit < 0) throw new RangeError('maxTokens 必须是非负整数');
    const rust = layer('rust-core');
    if (rust.loaded && rust.module && typeof (rust.module as RustCoreNativeModule).codeTokenize === 'function') {
      try {
        const result = (rust.module as RustCoreNativeModule).codeTokenize!(source, language, limit);
        if (result && result.tokens instanceof Uint32Array && result.lineStarts instanceof Uint32Array) return result;
      } catch (error) {
        markUnavailable('rust-core', error);
      }
    }
    return codeTokenizeFallback(source, language, limit);
  }

  function emitHtmlAst(dtoJson: string, optionsJson: string): EmitHtmlAstResult {
    if (typeof dtoJson !== 'string' || typeof optionsJson !== 'string') throw new TypeError('emitHtmlAst 参数必须是字符串');
    const cpp = layer('cpp-render');
    if (cpp.loaded && cpp.module && typeof (cpp.module as CppRenderNativeModule).emitHtmlAst === 'function') {
      try {
        const parsed = JSON.parse((cpp.module as CppRenderNativeModule).emitHtmlAst!(dtoJson, optionsJson)) as EmitHtmlAstResult;
        if (parsed && typeof parsed.code === 'string' && Array.isArray(parsed.mappings)) return parsed;
      } catch {
        // 输入非法或原生异常时交给同语义回退处理（非法 JSON 在回退中同样抛出）
      }
    }
    return emitHtmlAstFallback(dtoJson, optionsJson);
  }

  function emitTokens(source: string, tokens: Uint32Array, mode = 0): string {
    if (typeof source !== 'string' || !(tokens instanceof Uint32Array)) throw new TypeError('emitTokens 参数类型无效');
    const m = mode === 1 || mode === 2 ? mode : 0;
    const cpp = layer('cpp-render');
    if (cpp.loaded && cpp.module && typeof (cpp.module as CppRenderNativeModule).emitTokens === 'function') {
      try {
        return (cpp.module as CppRenderNativeModule).emitTokens!(source, tokens, m);
      } catch (error) {
        markUnavailable('cpp-render', error);
      }
    }
    return emitTokensFallback(source, tokens, m);
  }

  return {
    get layers() {
      return describe();
    },
    hashText,
    search,
    downsampleRgba,
    ggbZipIndex,
    ggbScriptScan,
    inflateRaw,
    zipCrc32,
    analyzeCode,
    sourceLineIndex,
    utf8Valid,
    htmlAstIndex,
    applySourcePatches,
    htmlTagScan,
    codeTokenize,
    emitHtmlAst,
    emitTokens,
    describe,
  };
}

// 仅供测试与诊断：直接暴露单文件检索回退，便于和原生语义对照。
export { searchTextFallback };
