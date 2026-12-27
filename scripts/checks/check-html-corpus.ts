// 只读语料压力测试：遍历外源 HTML 目录，验证任意体积/任意 DOM 来源的 AST 解析、往返与编辑。
// 用法：node --import tsx scripts/checks/check-html-corpus.ts [dir1] [dir2]
// 严禁修改外源目录：开始与结束各做一次 SHA-256 快照并逐文件比对。
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  applyHtmlAstEdit, importThirdPartyHtml, parseHtmlAst, serializeHtmlAst,
} from '../../packages/web-source-parser/src/index.ts';

const DEFAULT_DIRS = [
  'C:/Users/QBZ95/Desktop/tools/codes/teacher-toolbox',
  'C:/Users/QBZ95/Desktop/tools/codes/student-number-picker',
];
const dirs = process.argv.slice(2).length > 0 ? process.argv.slice(2) : DEFAULT_DIRS;

function collect(dir: string, out: string[] = []): string[] {
  if (!statSyncSafe(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collect(full, out);
    else if (/\.html?$/i.test(entry.name)) out.push(full);
  }
  return out;
}

function statSyncSafe(path: string): boolean {
  try { return statSync(path).isDirectory(); } catch { return false; }
}

function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function structureFingerprint(doc: ReturnType<typeof parseHtmlAst>): string {
  const parts: string[] = [];
  for (const node of doc.index.values()) {
    if (node.kind !== 'element') continue;
    const attrs = node.attrs.map((a) => `${a.name}=${a.value}`).sort().join(',');
    parts.push(`${node.namespace || ''}:${node.name}[${attrs}]`);
  }
  return parts.join('|');
}

const files = dirs.flatMap((dir) => collect(resolve(dir)));
if (files.length === 0) {
  console.error('未找到任何 HTML 文件');
  process.exit(2);
}
const before = new Map(files.map((file) => [file, sha256(file)]));
const failures: string[] = [];
let totalBytes = 0;
let totalNodes = 0;
let maxParseMs = 0;
let maxEditMs = 0;
let maxSize = 0;
let edits = 0;
let roundTrips = 0;
const started = performance.now();

for (const file of files) {
  const source = readFileSync(file, 'utf8');
  totalBytes += source.length;
  maxSize = Math.max(maxSize, source.length);
  try {
    const doc = parseHtmlAst(source);
    totalNodes += doc.stats.nodes;
    maxParseMs = Math.max(maxParseMs, doc.stats.parseMs);
    const serialized = serializeHtmlAst(doc.root, doc.source);
    const reparsed = parseHtmlAst(serialized);
    if (structureFingerprint(doc) !== structureFingerprint(reparsed)) {
      failures.push(`${file}: AST 往返结构不一致`);
    } else {
      roundTrips += 1;
    }
    const editable = [...doc.index.values()].find((n) => n.kind === 'element' && n.startTag && n.attrs.length > 0)
      || [...doc.index.values()].find((n) => n.kind === 'element' && n.startTag);
    if (editable) {
      const t0 = performance.now();
      const result = applyHtmlAstEdit(doc, { type: 'set-attr', id: editable.id, name: 'data-corpus-check', value: 'ok' });
      maxEditMs = Math.max(maxEditMs, performance.now() - t0);
      if (!result.ast.source.includes('data-corpus-check="ok"')) failures.push(`${file}: AST 精确编辑未写入属性`);
      edits += 1;
    }
    const imported = importThirdPartyHtml([{ path: file.split(/[\\/]/).pop() || 'index.html', content: source }]);
    if (!imported.editableBlocks && imported.editableBlocks.length === 0) failures.push(`${file}: 无法抽取可编辑块`);
  } catch (err) {
    failures.push(`${file}: ${String(err)}`);
  }
}

const after = new Map(files.map((file) => [file, sha256(file)]));
for (const file of files) {
  if (before.get(file) !== after.get(file)) failures.push(`${file}: 外源文件被修改（严重违规）`);
}

const summary = {
  files: files.length,
  totalBytes,
  maxFileBytes: maxSize,
  totalAstNodes: totalNodes,
  roundTrips,
  surgicalEdits: edits,
  maxParseMs: Number(maxParseMs.toFixed(1)),
  maxEditMs: Number(maxEditMs.toFixed(1)),
  totalMs: Number((performance.now() - started).toFixed(1)),
  readOnlyVerified: failures.every((f) => !f.includes('外源文件被修改')),
  failures: failures.slice(0, 20),
};
console.log('HTML CORPUS CHECK:', JSON.stringify(summary, null, 2));
if (failures.length > 0) process.exit(1);
