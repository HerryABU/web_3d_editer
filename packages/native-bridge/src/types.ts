/** 原生层名：Rust 计算/IO 扩展与 C++ 渲染/像素扩展。 */
export type NativeLayerName = 'rust-core' | 'cpp-render';
export type NativeLanguage = 'rust' | 'cpp';

/** 待检索的文件（由调用方从项目快照读取文本）。 */
export interface SearchFile {
  path: string;
  text: string;
}

export interface SearchOptions {
  /** 是否区分大小写（默认 false） */
  caseSensitive?: boolean;
  /** 每个文件最多返回的命中数（默认 20） */
  maxHitsPerFile?: number;
}

/** 文本检索命中：行号 / 列号均从 1 开始；column 为 UTF-16 码元偏移。 */
export interface SearchHit {
  path: string;
  line: number;
  column: number;
  preview: string;
}

import type { CodeAnalysis, GgbScriptHit, ZipIndexEntry } from './ggb/types.ts';
import type { CodeTokenizeResult } from './code/types.ts';
import type { EmitHtmlAstResult } from './code/fallback-codegen.ts';

export type { CodeAnalysis, GgbScriptHit, ZipIndexEntry };
export type { CodeTokenizeResult } from './code/types.ts';
export type { EmitHtmlAstResult, EmitHtmlOptions, AstCodeMapping } from './code/fallback-codegen.ts';

/** Rust 原生 HTML 结构索引结果（UTF-16 偏移）。 */
export interface NativeHtmlAstIndex {
  nodes: Array<{
    kind: string;
    name: string;
    start: number;
    end: number;
    startTagStart: number;
    startTagEnd: number;
    endTagStart: number;
    endTagEnd: number;
    depth: number;
    selfClosing: boolean;
    attrs: Array<{ name: string; value: string; start: number; end: number }>;
  }>;
  diagnostics: Array<{ offset: number; code: string }>;
  stats: { nodes: number; maxDepth: number; bytes: number; truncated: boolean };
}

/** C++ 字节级标签扫描交叉校验结果。 */
export interface NativeHtmlTagScan {
  tags: number;
  attrs: number;
  maxDepth: number;
  bytes: number;
}

/** Rust 原生模块（native/rust-core）导出的形状（napi-rs snake_case → camelCase）。 */
export interface RustCoreNativeModule {
  addonVersion?: () => string;
  fnv1a64Hex: (input: string) => string;
  searchText: (text: string, query: string, caseSensitive: boolean) => Array<{ line: number; column: number; preview: string }>;
  /** 0.2.0+：解析 ZIP 中央目录 */
  ggbZipIndex?: (bytes: Uint8Array) => ZipIndexEntry[];
  /** 0.2.0+：扫描 geogebra.xml 对象脚本 */
  ggbScriptScan?: (xml: string) => GgbScriptHit[];
  /** 0.3.0+：源码静态分析（编辑器内核） */
  analyzeCode?: (source: string) => CodeAnalysis;
  /** 0.4.0+：HTML AST 结构索引 */
  htmlAstIndex?: (source: string) => string;
  /** 0.5.0+：VS Code 风格词法与代码结构扫描（TypedArray 输出） */
  codeTokenize?: (source: string, language: string, maxTokens?: number) => CodeTokenizeResult;
  /** 0.5.0+：规范 TokenKind 名称表 */
  codeTokenKinds?: () => string[];
}

/** C++ 原生模块（native/cpp-render）导出的形状（纯 Node-API C ABI）。 */
export interface CppRenderNativeModule {
  addonVersion?: () => string;
  downsampleRgba: (
    width: number,
    height: number,
    pixels: Uint8Array,
    targetWidth: number,
    targetHeight: number,
  ) => Uint8Array;
  /** 0.2.0+：RAW DEFLATE 解压（.ggb ZIP 条目） */
  inflateRaw?: (bytes: Uint8Array) => Uint8Array;
  /** 0.2.0+：CRC-32 校验 */
  zipCrc32?: (bytes: Uint8Array) => number;
  /** 0.2.2+：源码行索引（UTF-8 字节偏移） */
  sourceLineIndex?: (text: string) => Uint32Array;
  /** 0.2.2+：严格 UTF-8 合法性校验 */
  utf8Valid?: (text: string) => boolean;
  /** 0.3.0+：C++ 精确源码补丁应用（UTF-16 偏移） */
  applySourcePatches?: (source: string, patchesJson: string) => string;
  /** 0.3.0+：C++ 快速标签扫描交叉校验 */
  htmlTagScan?: (source: string) => string;
  /** 0.4.0+：C++ HTML AST 代码生成（返回 JSON 字符串，含节点区间映射） */
  emitHtmlAst?: (nodesJson: string, optionsJson: string) => string;
  /** 0.4.0+：C++ 基于 Token 流的代码安全重排/压缩 */
  emitTokens?: (source: string, tokens: Uint32Array, mode: number) => string;
}

export interface NativeLayerReport {
  name: NativeLayerName;
  language: NativeLanguage;
  /** 二进制文件名，例如 rust-core.node */
  binary: string;
  /** 完整加载路径 */
  path: string;
  loaded: boolean;
  version: string | null;
  error: string | null;
}

/** 原生能力不可用或调用失败时，同一套 API 由纯 TS 实现兜底。 */
export interface NativeRuntime {
  /** 各原生层加载状态（可调用 describe() 获取最新快照） */
  readonly layers: readonly NativeLayerReport[];
  /** FNV-1a 64 位哈希（UTF-8 字节），返回 16 位小写十六进制 */
  hashText(input: string): string;
  /** 逐行检索文本，按文件顺序返回命中 */
  search(files: readonly SearchFile[], query: string, options?: SearchOptions): SearchHit[];
  /** RGBA 位图区域平均重采样（用于页面截图缩略图） */
  downsampleRgba(
    width: number,
    height: number,
    pixels: Uint8Array,
    targetWidth: number,
    targetHeight: number,
  ): Uint8Array;
  /** Rust：ZIP 中央目录索引；原生层缺失时回退 TS */
  ggbZipIndex(bytes: Uint8Array): ZipIndexEntry[];
  /** Rust：geogebra.xml 对象脚本扫描；原生层缺失时回退 TS */
  ggbScriptScan(xml: string): GgbScriptHit[];
  /** C++：RAW DEFLATE 解压；原生层缺失时回退 DecompressionStream */
  inflateRaw(bytes: Uint8Array): Promise<Uint8Array>;
  /** C++：CRC-32 校验；原生层缺失时回退 TS */
  zipCrc32(bytes: Uint8Array): number;
  /** Rust：编辑器内核源码静态分析 */
  analyzeCode(source: string): CodeAnalysis;
  /** C++：源码行索引与 UTF-8 校验 */
  sourceLineIndex(text: string): Uint32Array;
  utf8Valid(text: string): boolean;
  /** Rust：HTML AST 扁平结构索引（UTF-16 偏移） */
  htmlAstIndex(source: string): NativeHtmlAstIndex;
  /** C++：源码精确补丁应用（UTF-16 偏移，拒绝重叠/越界） */
  applySourcePatches(source: string, patches: Array<{ start: number; end: number; text: string }>): string;
  /** C++：快速标签扫描交叉校验 */
  htmlTagScan(source: string): NativeHtmlTagScan;
  /** Rust：代码词法与结构扫描（括号/标签配对、折叠区间、Token 直方图）；缺失时回退纯 TS */
  codeTokenize(source: string, language: string, maxTokens?: number): CodeTokenizeResult;
  /** C++：由扁平 AST DTO 生成格式化或压缩 HTML 代码与节点映射；缺失时回退纯 TS */
  emitHtmlAst(dtoJson: string, optionsJson: string): EmitHtmlAstResult;
  /** C++：从 Token 流重新生成代码（安全压缩/重排）；缺失时回退纯 TS */
  emitTokens(source: string, tokens: Uint32Array, mode?: number): string;
  describe(): NativeLayerReport[];
}
