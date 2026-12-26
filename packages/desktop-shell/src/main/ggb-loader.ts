/**
 * 桌面主进程的 `.ggb` 原生加速加载器（Node.js 编排）：
 * 1. Rust 解析 ZIP 中央目录、快速扫描 geogebra.xml 对象脚本
 * 2. C++（zlib）解压条目、校验 CRC-32；不可用时走 Node.js zlib / TS 回退
 * 3. Node.js vm 对 GeoGebra 转译后的 JS 做语法诊断
 * 4. 复用 @web3d/ggb-format 的纯逻辑映射生成项目文档
 */
import { performance } from 'node:perf_hooks';
import vm from 'node:vm';
import { inflateRawSync } from 'node:zlib';
import { importGgbEntries } from '../../../ggb-format/src/index.ts';
import type { NativeRuntime, ZipIndexEntry } from '../../../native-bridge/src/index.ts';

export interface GgbImportDiagnostics {
  nativeLayers: string[];
  decompressor: 'cpp-render' | 'node-zlib' | 'ts-fallback';
  entries: number;
  scriptHits: number;
  syntaxErrors: string[];
  elapsedMs: number;
}

export interface DesktopGgbImport {
  project: unknown;
  warnings: string[];
  diagnostics: GgbImportDiagnostics;
}

const NEEDED_PATHS = new Set(['geogebra.xml', 'geogebra_javascript.js']);

function normalizeZipPath(path: string): string {
  return path.replace(/\\/g, '/');
}

function findEntry(index: ZipIndexEntry[], suffix: string): ZipIndexEntry | undefined {
  return index.find((entry) => {
    const path = normalizeZipPath(entry.path);
    return path === suffix || path.endsWith(`/${suffix}`);
  });
}

function u16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}
function u32(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0);
}

function localDataRange(bytes: Uint8Array, entry: ZipIndexEntry): { start: number; end: number } {
  const header = entry.localHeaderOffset;
  if (header + 30 > bytes.length || u32(bytes, header) !== 0x04034b50) {
    throw new Error(`ZIP 本地头损坏：${entry.path}`);
  }
  const nameLen = u16(bytes, header + 26);
  const extraLen = u16(bytes, header + 28);
  const start = header + 30 + nameLen + extraLen;
  const end = start + entry.compressedSize;
  if (end > bytes.length) throw new Error(`ZIP 条目越界：${entry.path}`);
  return { start, end };
}

/** 通过 Rust 索引 + C++ / Node.js 解压 + ggb-format 映射加载 `.ggb`。 */
export async function importGgbWithRuntime(bytes: Uint8Array, runtime: NativeRuntime): Promise<DesktopGgbImport> {
  const started = performance.now();
  if (!(bytes instanceof Uint8Array) || bytes.length < 22) throw new Error('不是有效的 .ggb 文件：内容过短');
  const index = runtime.ggbZipIndex(bytes);
  const xmlEntry = findEntry(index, 'geogebra.xml');
  if (!xmlEntry) throw new Error('不是有效的 .ggb 文件：压缩包内缺少 geogebra.xml');

  const layers = runtime.describe();
  const cppLoaded = layers.find((layer) => layer.name === 'cpp-render')?.loaded === true;
  const rustLoaded = layers.find((layer) => layer.name === 'rust-core')?.loaded === true;
  const decompressor: GgbImportDiagnostics['decompressor'] = cppLoaded
    ? 'cpp-render' : (typeof inflateRawSync === 'function' ? 'node-zlib' : 'ts-fallback');

  const entries = new Map<string, Uint8Array>();
  const selected = index.filter((entry) => {
    const path = normalizeZipPath(entry.path);
    return path === 'geogebra.xml' || path.endsWith('/geogebra.xml')
      || path === 'geogebra_javascript.js' || path.endsWith('/geogebra_javascript.js')
      || NEEDED_PATHS.has(path);
  });

  for (const entry of selected) {
    const { start, end } = localDataRange(bytes, entry);
    const payload = bytes.subarray(start, end);
    let data: Uint8Array;
    if (entry.method === 0) data = payload.slice();
    else if (entry.method === 8) {
      data = cppLoaded ? await runtime.inflateRaw(payload) : new Uint8Array(inflateRawSync(payload));
    } else throw new Error(`不支持的 ZIP 压缩方式 ${entry.method}：${entry.path}`);
    if (data.length !== entry.uncompressedSize) {
      throw new Error(`ZIP 条目长度不匹配：${entry.path}`);
    }
    if (runtime.zipCrc32(data) !== entry.crc32) {
      throw new Error(`ZIP 条目 CRC 校验失败：${entry.path}`);
    }
    entries.set(entry.path, data);
  }

  const xml = new TextDecoder('utf-8').decode(entries.get(xmlEntry.path));
  const scriptHits = runtime.ggbScriptScan(xml).length;
  const imported = importGgbEntries(entries);
  const syntaxErrors: string[] = [];
  for (const script of imported.project.scripts || []) {
    try {
      new vm.Script(script.executable, { filename: script.name });
    } catch (error) {
      syntaxErrors.push(`${script.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return {
    project: imported.project,
    warnings: [...imported.warnings, ...syntaxErrors.map((line) => `脚本语法提示：${line}`)],
    diagnostics: {
      nativeLayers: layers.map((layer) => `${layer.name}=${layer.loaded ? (layer.version || 'loaded') : 'fallback'}`),
      decompressor,
      entries: index.length,
      scriptHits,
      syntaxErrors,
      elapsedMs: Number((performance.now() - started).toFixed(2)),
    },
  };
}
