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

/** Rust 原生模块（native/rust-core）导出的形状（napi-rs snake_case → camelCase）。 */
export interface RustCoreNativeModule {
  addonVersion?: () => string;
  fnv1a64Hex: (input: string) => string;
  searchText: (text: string, query: string, caseSensitive: boolean) => Array<{ line: number; column: number; preview: string }>;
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
  describe(): NativeLayerReport[];
}
