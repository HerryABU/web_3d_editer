import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  CppRenderNativeModule,
  NativeLayerName,
  NativeLayerReport,
  NativeLanguage,
  RustCoreNativeModule,
} from './types.ts';

export type NativeModule = RustCoreNativeModule | CppRenderNativeModule;

export const NATIVE_LAYER_NAMES: readonly NativeLayerName[] = ['rust-core', 'cpp-render'];

export const NATIVE_BINARY_NAMES: Record<NativeLayerName, string> = {
  'rust-core': 'rust-core.node',
  'cpp-render': 'cpp-render.node',
};

export const NATIVE_LANGUAGES: Record<NativeLayerName, NativeLanguage> = {
  'rust-core': 'rust',
  'cpp-render': 'cpp',
};

function moduleDir(): string | null {
  try {
    const url = import.meta.url;
    if (typeof url === 'string' && url.startsWith('file:')) return dirname(fileURLToPath(url));
  } catch {
    // 被 esbuild 打成 CJS（Electron 主进程）时没有 import.meta；此时应显式传入 nativeRoot
  }
  return null;
}

/** 构建脚本输出目录：packages/native-bridge/native/<platform>-<arch>/<layer>.node（CJS 打包下回退到 cwd/native）。 */
export function defaultNativeRoot(): string {
  const dir = moduleDir();
  return dir ? resolve(dir, '..', 'native') : resolve(process.cwd(), 'native');
}

/** ESM 下用 createRequire；被打进 Electron 主进程 CJS 包时直接用原生 require。 */
function defaultModuleLoader(): (binaryPath: string) => unknown {
  if (typeof require === 'function') return require as (binaryPath: string) => unknown;
  return createRequire(import.meta.url);
}

export interface LoadNativeOptions {
  platform?: string;
  arch?: string;
  /** 原生二进制根目录；打包后可由主进程传入 resources/native 或 app.asar.unpacked 路径 */
  nativeRoot?: string;
  /** 直接指定某个层的 .node 绝对路径（优先于 nativeRoot） */
  binaryPath?: string;
  /** 测试注入：替代 require 加载 .node */
  requireModule?: (binaryPath: string) => unknown;
  /** false 时完全不尝试加载（forceFallback / 诊断），报告里保留原因 */
  enabled?: boolean;
}

export interface LoadedNativeLayer extends NativeLayerReport {
  module: NativeModule | null;
}

/** 解析某一层原生二进制的路径。 */
export function nativeBinaryPath(layer: NativeLayerName, options: Pick<LoadNativeOptions, 'platform' | 'arch' | 'nativeRoot' | 'binaryPath'> = {}): string {
  if (options.binaryPath) return resolve(options.binaryPath);
  const platform = options.platform ?? process.platform;
  const arch = options.arch ?? process.arch;
  const root = options.nativeRoot ? resolve(options.nativeRoot) : defaultNativeRoot();
  return join(root, `${platform}-${arch}`, NATIVE_BINARY_NAMES[layer]);
}

function missingExports(layer: NativeLayerName, module: Record<string, unknown>): string[] {
  const required = layer === 'rust-core'
    ? ['fnv1a64Hex', 'searchText', 'htmlAstIndex']
    : ['downsampleRgba', 'applySourcePatches', 'htmlTagScan'];
  return required.filter((key) => typeof module[key] !== 'function');
}

function readVersion(module: Record<string, unknown>): string | null {
  if (typeof module.addonVersion !== 'function') return null;
  try {
    const version = (module.addonVersion as () => unknown)();
    return typeof version === 'string' ? version : null;
  } catch {
    return null;
  }
}

/**
 * 加载单个原生层（rust-core / cpp-render）。
 * 任何失败（文件缺失、ABI 不匹配、导出不完整）都不抛出，而是返回 loaded=false + error 供回退。
 */
export function loadNativeLayer(layer: NativeLayerName, options: LoadNativeOptions = {}): LoadedNativeLayer {
  const binary = NATIVE_BINARY_NAMES[layer];
  const binaryPath = nativeBinaryPath(layer, options);
  const base = { name: layer, language: NATIVE_LANGUAGES[layer], binary, path: binaryPath };

  if (options.enabled === false) {
    return { ...base, loaded: false, version: null, error: '原生加载已禁用', module: null };
  }
  if (!options.requireModule && !existsSync(binaryPath)) {
    return { ...base, loaded: false, version: null, error: `未找到原生二进制：${binaryPath}`, module: null };
  }

  try {
    const loader = options.requireModule ?? defaultModuleLoader();
    const raw = loader(binaryPath);
    if (!raw || typeof raw !== 'object') {
      return { ...base, loaded: false, version: null, error: '原生模块导出不是对象', module: null };
    }
    const module = raw as Record<string, unknown>;
    const missing = missingExports(layer, module);
    if (missing.length > 0) {
      return { ...base, loaded: false, version: null, error: `原生模块缺少导出函数：${missing.join(', ')}`, module: null };
    }
    return {
      ...base,
      loaded: true,
      version: readVersion(module),
      error: null,
      module: module as unknown as NativeModule,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ...base, loaded: false, version: null, error: `加载原生模块失败：${message}`, module: null };
  }
}

/** 去掉内部 module 引用，只保留可序列化的状态报告。 */
export function toLayerReport(layer: LoadedNativeLayer): NativeLayerReport {
  return {
    name: layer.name,
    language: layer.language,
    binary: layer.binary,
    path: layer.path,
    loaded: layer.loaded,
    version: layer.version,
    error: layer.error,
  };
}
