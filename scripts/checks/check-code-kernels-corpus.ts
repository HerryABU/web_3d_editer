// 只读语料三层代码内核与 C++ 代码生成压力测试：
// 1) 对全部文件（含二进制与 .git 元数据）做前后 SHA-256 全量快照，验证零修改/零增删；
// 2) 直接加载原生 rust-core.node 与 cpp-render.node，与纯 TS 回退逐元素比对词法与结构数组；
// 3) 对 HTML 语料运行 C++ emitHtmlAst（原生 vs 回退一致）与 parse5 重解析元素指纹往返校验；
// 4) 运行 Node.js 三层编排内核 createCodeIntelKernel，校验 nativeLayers、交叉校验字段与大纲区间合法性。
// 用法：node --import tsx scripts/checks/check-code-kernels-corpus.ts [dir1] [dir2]
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, relative, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createNativeRuntime } from '../../packages/native-bridge/src/runtime.ts';
import {
  buildAstEmitDto, codeTokenizeFallback, detectCodeLanguage, emitHtmlAstFallback,
  emitTokensFallback, TOKEN_KIND_COUNT,
} from '../../packages/native-bridge/src/code/index.ts';
import type { CodeTokenizeResult } from '../../packages/native-bridge/src/code/types.ts';
import { parseHtmlAst } from '../../packages/web-source-parser/src/index.ts';
import { createCodeIntelKernel } from '../../packages/desktop-shell/src/main/code-intel-kernel.ts';

interface NativeRustLexer {
  codeTokenize: (source: string, language: string, maxTokens?: number) => CodeTokenizeResult;
}
interface NativeCppCodegen {
  emitHtmlAst: (dtoJson: string, optionsJson: string) => string;
  emitTokens: (source: string, tokens: Uint32Array, mode: number) => string;
}

const require = createRequire(import.meta.url);
const nativeDir = resolve('packages/native-bridge/native/win32-x64');
const rust = require(resolve(nativeDir, 'rust-core.node')) as NativeRustLexer & { codeTokenKinds: () => string[] };
const cpp = require(resolve(nativeDir, 'cpp-render.node')) as NativeCppCodegen;

const DEFAULT_DIRS = [
  'C:/Users/QBZ95/Desktop/tools/codes/teacher-toolbox',
  'C:/Users/QBZ95/Desktop/tools/codes/student-number-picker',
];
const dirs = (process.argv.slice(2).length > 0 ? process.argv.slice(2) : DEFAULT_DIRS).map((d) => resolve(d));
const TEXT_EXT = /\.(?:html?|css|m?js|cjs|json)$/i;

function walkAll(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkAll(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function sha256Buffer(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

function snapshotAll(roots: string[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const root of roots) {
    for (const file of walkAll(root)) map.set(file, sha256Buffer(readFileSync(file)));
  }
  return map;
}

function assertSameU32(label: string, a: Uint32Array, b: Uint32Array): string | null {
  if (a.length !== b.length) return `${label} 长度不一致 native=${a.length} ts=${b.length}`;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return `${label}[${i}] 不一致 native=${a[i]} ts=${b[i]}`;
  }
  return null;
}

function sortedMappings(mappings: Array<{ id: string; start: number; end: number }>): string {
  return JSON.stringify([...mappings].sort((x, y) => (x.start - y.start) || (y.end - x.end) || x.id.localeCompare(y.id)));
}

function elementFingerprint(doc: ReturnType<typeof parseHtmlAst>): string {
  const parts: string[] = [];
  for (const node of doc.index.values()) {
    if (node.kind !== 'element') continue;
    const attrs = node.attrs.map((a) => `${a.name}=${a.value}`).sort().join(',');
    parts.push(`${node.namespace || ''}:${node.name}[${attrs}]`);
  }
  return parts.join('|');
}

function validateTokenInvariants(lex: CodeTokenizeResult, sourceLength: number): string | null {
  if (lex.lineStarts.length !== lex.lineCount) return `lineStarts 长度 ${lex.lineStarts.length} != lineCount ${lex.lineCount}`;
  for (let i = 1; i < lex.lineStarts.length; i += 1) {
    if (lex.lineStarts[i] <= lex.lineStarts[i - 1]) return `lineStarts 非严格递增 @${i}`;
  }
  let prevEnd = 0;
  for (let i = 0; i < lex.tokens.length; i += 4) {
    const s = lex.tokens[i];
    const e = lex.tokens[i + 1];
    const kind = lex.tokens[i + 2] & 0xffff;
    if (s >= e || e > sourceLength) return `token 区间非法 @${i / 4}: [${s},${e}) len=${sourceLength}`;
    if (s < prevEnd) return `token 重叠 @${i / 4}: start=${s} < prevEnd=${prevEnd}`;
    if (kind >= TOKEN_KIND_COUNT) return `token kind 越界 @${i / 4}: ${kind}`;
    prevEnd = e;
  }
  return null;
}

console.log('正在对全部语料文件（含二进制与元数据）做 SHA-256 基线快照…');
const baseline = snapshotAll(dirs);
const runtime = createNativeRuntime();
const layerInfo = runtime.describe();
const kernel = createCodeIntelKernel(runtime);

interface CorpusStats {
  root: string;
  totalFilesOnDisk: number;
  totalBytesOnDisk: number;
  textSourceFiles: number;
  skippedBinaryTextExt: number;
  languageCounts: Record<string, number>;
  totalSourceBytes: number;
  totalTokens: number;
  maxTokensInFile: number;
  maxFileBytes: number;
  maxFileName: string;
  maxLines: number;
  nativeParityChecked: number;
  nativeParityExact: number;
  nativeLexMsTotal: number;
  tsFallbackLexMsTotal: number;
  emitTokensParityChecked: number;
  htmlFilesParsed: number;
  cppEmitChecked: number;
  cppEmitMinifyChecked: number;
  roundTripExact: number;
  roundTripMismatches: Array<{ file: string; sourceElements: number; emittedElements: number }>;
  orchestrationKernelChecked: number;
  truncatedCapTested: number;
}

const corpusStats: CorpusStats[] = [];
const failures: string[] = [];
const globalStart = performance.now();

for (const root of dirs) {
  const allFiles = walkAll(root);
  let totalBytesOnDisk = 0;
  for (const f of allFiles) totalBytesOnDisk += statSync(f).size;

  const stats: CorpusStats = {
    root,
    totalFilesOnDisk: allFiles.length,
    totalBytesOnDisk,
    textSourceFiles: 0,
    skippedBinaryTextExt: 0,
    languageCounts: {},
    totalSourceBytes: 0,
    totalTokens: 0,
    maxTokensInFile: 0,
    maxFileBytes: 0,
    maxFileName: '',
    maxLines: 0,
    nativeParityChecked: 0,
    nativeParityExact: 0,
    nativeLexMsTotal: 0,
    tsFallbackLexMsTotal: 0,
    emitTokensParityChecked: 0,
    htmlFilesParsed: 0,
    cppEmitChecked: 0,
    cppEmitMinifyChecked: 0,
    roundTripExact: 0,
    roundTripMismatches: [],
    orchestrationKernelChecked: 0,
    truncatedCapTested: 0,
  };

  const textFiles: Array<{ file: string; rel: string; source: string }> = [];
  for (const file of allFiles) {
    if (!TEXT_EXT.test(file)) continue;
    const raw = readFileSync(file);
    // 跳过扩展名为文本但含 NUL 的二进制资源
    if (raw.subarray(0, Math.min(raw.length, 65536)).includes(0)) {
      stats.skippedBinaryTextExt += 1;
      continue;
    }
    const source = raw.toString('utf8');
    textFiles.push({ file, rel: relative(root, file).replace(/\\/g, '/'), source });
  }

  // 最大文件用于 maxTokens 截断压力测试
  const bySizeDesc = [...textFiles].sort((a, b) => b.source.length - a.source.length);
  for (const item of bySizeDesc.slice(0, 10)) {
    const lang = detectCodeLanguage(item.source, item.rel);
    const nat = rust.codeTokenize(item.source, lang, 500);
    const ts = codeTokenizeFallback(item.source, lang, 500);
    const diff = assertSameU32('trunc.tokens', nat.tokens, ts.tokens);
    if (diff || !nat.truncated || nat.tokenCount > 500) {
      failures.push(`${item.rel}: maxTokens=500 截断异常 ${diff || `tokenCount=${nat.tokenCount} truncated=${nat.truncated}`}`);
    } else {
      stats.truncatedCapTested += 1;
    }
  }

  // 三层编排内核抽样：全部非超大 HTML + 每个语料最多 200 个 JS/CSS/JSON（按大小均匀抽样）
  const htmlCandidates = textFiles.filter((t) => /\.html?$/i.test(t.rel) && t.source.length <= 3_000_000);
  const otherCandidates = textFiles.filter((t) => !/\.html?$/i.test(t.rel));
  const step = Math.max(1, Math.floor(otherCandidates.length / 200));
  const kernelTargets = new Set<string>([
    ...htmlCandidates.map((t) => t.file),
    ...otherCandidates.filter((_, i) => i % step === 0).slice(0, 200).map((t) => t.file),
  ]);

  for (const item of textFiles) {
    const { file, rel, source } = item;
    const lang = detectCodeLanguage(source, rel);
    stats.textSourceFiles += 1;
    stats.languageCounts[lang] = (stats.languageCounts[lang] || 0) + 1;
    stats.totalSourceBytes += source.length;
    if (source.length > stats.maxFileBytes) {
      stats.maxFileBytes = source.length;
      stats.maxFileName = rel;
    }
    if (source.length > 2_500_000 && !/\.html?$/i.test(rel)) {
      // 超大打包 JS（>2.5MB）只做原生词法正确性与行号/token 合法性校验，跳过 TS 慢速回退逐元素比对
      const t0 = performance.now();
      const natOnly = rust.codeTokenize(source, lang);
      stats.nativeLexMsTotal += performance.now() - t0;
      const inv = validateTokenInvariants(natOnly, source.length);
      if (inv) failures.push(`${rel}: ${inv}`);
      stats.nativeParityChecked += 1;
      continue;
    }

    try {
      const t0 = performance.now();
      const nat = rust.codeTokenize(source, lang);
      const t1 = performance.now();
      const ts = codeTokenizeFallback(source, lang);
      const t2 = performance.now();
      stats.nativeLexMsTotal += t1 - t0;
      stats.tsFallbackLexMsTotal += t2 - t1;
      stats.nativeParityChecked += 1;
      stats.totalTokens += nat.tokenCount;
      stats.maxTokensInFile = Math.max(stats.maxTokensInFile, nat.tokenCount);
      stats.maxLines = Math.max(stats.maxLines, nat.lineCount);

      const diffs = [
        assertSameU32('tokens', nat.tokens, ts.tokens),
        assertSameU32('lineStarts', nat.lineStarts, ts.lineStarts),
        assertSameU32('brackets', nat.brackets, ts.brackets),
        assertSameU32('unmatched', nat.unmatched, ts.unmatched),
        assertSameU32('tagPairs', nat.tagPairs, ts.tagPairs),
        assertSameU32('folds', nat.folds, ts.folds),
        assertSameU32('kindCounts', nat.kindCounts, ts.kindCounts),
      ].filter(Boolean);
      if (nat.tokenCount !== ts.tokenCount || nat.lineCount !== ts.lineCount || nat.truncated !== ts.truncated) {
        diffs.push('标量统计不一致');
      }
      if (diffs.length > 0) {
        failures.push(`${rel}: 原生与 TS 词法不一致 -> ${diffs.join('; ')}`);
      } else {
        stats.nativeParityExact += 1;
      }
      const inv = validateTokenInvariants(nat, source.length);
      if (inv) failures.push(`${rel}: ${inv}`);

      // C++ emitTokens 与 TS 回退一致性（≤512KB 全量 mode 0/2）
      if (source.length <= 524_288 && !nat.truncated) {
        for (const mode of [0, 2]) {
          const nOut = cpp.emitTokens(source, nat.tokens, mode);
          const tOut = emitTokensFallback(source, nat.tokens, mode);
          if (nOut !== tOut) failures.push(`${rel}: emitTokens mode=${mode} C++ 与 TS 不一致`);
        }
        stats.emitTokensParityChecked += 1;
      }

      if (lang === 'html') {
        const doc = parseHtmlAst(source);
        stats.htmlFilesParsed += 1;
        const dto = buildAstEmitDto(doc.root, source);
        // pretty 模式全量 HTML 校验
        const optsPretty = JSON.stringify({ indent: '  ' });
        const nEmit = JSON.parse(cpp.emitHtmlAst(dto, optsPretty)) as { code: string; mappings: Array<{ id: string; start: number; end: number }> };
        const tEmit = emitHtmlAstFallback(dto, optsPretty);
        if (nEmit.code !== tEmit.code || sortedMappings(nEmit.mappings) !== sortedMappings(tEmit.mappings)) {
          failures.push(`${rel}: C++ emitHtmlAst(pretty) 与 TS 回退不一致`);
        } else {
          stats.cppEmitChecked += 1;
        }
        // 元素指纹往返校验
        const reparsed = parseHtmlAst(nEmit.code);
        if (elementFingerprint(doc) === elementFingerprint(reparsed)) {
          stats.roundTripExact += 1;
        } else {
          stats.roundTripMismatches.push({
            file: rel,
            sourceElements: doc.stats.elements,
            emittedElements: reparsed.stats.elements,
          });
        }
        // minify 模式（≤1.5MB HTML）
        if (source.length <= 1_572_864) {
          const optsMin = JSON.stringify({ minify: true });
          const nMin = JSON.parse(cpp.emitHtmlAst(dto, optsMin)) as { code: string };
          const tMin = emitHtmlAstFallback(dto, optsMin);
          if (nMin.code !== tMin.code) failures.push(`${rel}: C++ emitHtmlAst(minify) 与 TS 回退不一致`);
          else stats.cppEmitMinifyChecked += 1;
        }
      }

      if (kernelTargets.has(file)) {
        const intel = kernel.tokenize(source, rel);
        stats.orchestrationKernelChecked += 1;
        const layers = intel.kernel.nativeLayers.join(',');
        if (!layers.includes('rust-core=0.5.0') || !layers.includes('cpp-render=0.4.0')) {
          failures.push(`${rel}: 三层内核未走原生层: ${layers}`);
        }
        for (const o of intel.outline) {
          if (o.start < 0 || o.end < o.start || o.end > source.length) {
            failures.push(`${rel}: 大纲区间越界 ${o.name} [${o.start},${o.end})`);
            break;
          }
        }
        if (lang === 'html' && (intel.crossCheck.cppTags === null || intel.crossCheck.astElements === null)) {
          failures.push(`${rel}: HTML 交叉校验缺少 cppTags 或 astElements`);
        }
      }
    } catch (err) {
      failures.push(`${rel}: 执行异常 ${String(err && (err as Error).stack || err)}`);
    }
  }

  corpusStats.push(stats);
}

console.log('正在复核全部语料文件的 SHA-256…');
const after = snapshotAll(dirs);
let modified = 0, added = 0, deleted = 0;
for (const [f, h] of baseline) {
  if (!after.has(f)) deleted += 1;
  else if (after.get(f) !== h) modified += 1;
}
for (const f of after.keys()) if (!baseline.has(f)) added += 1;
if (modified || added || deleted) failures.push(`语料目录发生变更：modified=${modified} added=${added} deleted=${deleted}`);

const summary = {
  readOnlyVerified: modified === 0 && added === 0 && deleted === 0,
  hashSnapshot: { filesBefore: baseline.size, filesAfter: after.size, modified, added, deleted },
  nativeLayers: layerInfo.map((l) => ({ name: l.name, loaded: l.loaded, version: l.version })),
  rustTokenKindsCount: rust.codeTokenKinds().length,
  totalMs: Number((performance.now() - globalStart).toFixed(1)),
  failureCount: failures.length,
  failures: failures.slice(0, 30),
  corpora: corpusStats.map((c) => ({
    ...c,
    totalBytesOnDiskMB: Number((c.totalBytesOnDisk / 1048576).toFixed(1)),
    totalSourceMB: Number((c.totalSourceBytes / 1048576).toFixed(2)),
    maxFileKB: Number((c.maxFileBytes / 1024).toFixed(1)),
    nativeLexMsAvg: Number((c.nativeLexMsTotal / Math.max(1, c.nativeParityChecked)).toFixed(2)),
    tsFallbackLexMsAvg: Number((c.tsFallbackLexMsTotal / Math.max(1, c.nativeParityChecked)).toFixed(2)),
    speedupVsTs: Number((c.tsFallbackLexMsTotal / Math.max(1, c.nativeLexMsTotal)).toFixed(2)),
    totalBytesOnDisk: undefined,
    totalSourceBytes: undefined,
  })),
};
console.log('CODE KERNEL CORPUS CHECK:', JSON.stringify(summary, null, 2));
if (failures.length > 0 || !summary.readOnlyVerified) process.exit(1);
