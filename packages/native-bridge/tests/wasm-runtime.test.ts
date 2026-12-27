import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createWasmRuntime } from '../src/wasm/runtime.ts';
import { buildAstEmitDto } from '../src/code/fallback-codegen.ts';
import { parseHtmlAst } from '@web3d/web-source-parser';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..', '..');
const wasmDir = join(repoRoot, 'packages/native-bridge/native/wasm');
const nodeAddonDir = join(repoRoot, 'packages/native-bridge/native', `${process.platform}-${process.arch}`);

interface TestNativeAddon {
  codeTokenize(s: string, l: string, m?: number): { tokens: Uint32Array } & Record<string, unknown>;
  emitHtmlAst(dto: string, opts: string): string;
  emitTokens(s: string, t: Uint32Array, mode: number): string;
  applySourcePatches(s: string, patchesJson: string): string;
  htmlTagScan(s: string): unknown;
}
function loadNativeAddon(name: string): TestNativeAddon | null {
  const p = join(nodeAddonDir, name);
  if (!existsSync(p)) return null;
  try { return createRequire(import.meta.url)(p) as TestNativeAddon; } catch { return null; }
}

test('Rust WASM 词法与原生 .node 7 组 TypedArray 逐元素一致（含裸 & 与 maxTokens）', async (t) => {
  const rustNode = loadNativeAddon('rust-core.node');
  if (!rustNode) return t.skip('本机未编译 rust-core.node');
  const rt = await createWasmRuntime(async () => ({
    rust: readFileSync(join(wasmDir, 'rust-core.wasm')),
    cpp: readFileSync(join(wasmDir, 'cpp-render.wasm')),
  }));
  const samples: Array<[string, string, number?]> = [
    ['<div class="a">AT&T 裸&文本<span>hi</span></div></section><template><b>t</b></template>', 'html', 0],
    ['<!DOCTYPE html><script>const x = `a${1+2}`;</script><style>.a{color:red}</style><p>段1<p>段2', 'html', 0],
    ['function hello(name) { return `你好 ${name}`; } // 注释 (括号\nconst n = 0o777n;', 'javascript', 0],
    ['<ul><li>a<li>b<li>c</ul>', 'html', 5],
  ];
  for (const [src, lang, limit] of samples) {
    const a = rustNode.codeTokenize(src, lang, limit) as Record<string, unknown>;
    const b = rt.codeTokenize(src, lang, limit);
    for (const key of ['tokens', 'lineStarts', 'brackets', 'unmatched', 'tagPairs', 'folds', 'kindCounts'] as const) {
      assert.deepEqual(Array.from(b[key]), Array.from(a[key] as Uint32Array), `${key} mismatch for ${lang}`);
    }
    assert.equal(b.tokenCount, a.tokenCount);
    assert.equal(b.lineCount, a.lineCount);
    assert.equal(b.truncated, a.truncated);
  }
});

test('C++ WASM 代码生成、Token 重排、补丁与标签扫描均与原生 .node 一致', async (t) => {
  const cppNode = loadNativeAddon('cpp-render.node');
  const rustNode = loadNativeAddon('rust-core.node');
  if (!cppNode || !rustNode) return t.skip('本机未编译原生扩展');
  const rt = await createWasmRuntime(async () => ({
    rust: readFileSync(join(wasmDir, 'rust-core.wasm')),
    cpp: readFileSync(join(wasmDir, 'cpp-render.wasm')),
  }));

  const html = '<!DOCTYPE html><html><body><div class="box">你好 & 世界<template><span>模板子节点</span></template></div><br><p>尾段</p></body></html>';
  const doc = parseHtmlAst(html);
  const dto = buildAstEmitDto(doc.root, html);
  const dtoJson = typeof dto === 'string' ? dto : JSON.stringify(dto);
  for (const opts of [{ indent: '  ' }, { minify: true }]) {
    const optJson = JSON.stringify(opts);
    const wasmRes = rt.emitHtmlAst(dtoJson, optJson);
    const nativeRes: { code: string; mappings: unknown } = JSON.parse(cppNode.emitHtmlAst(dtoJson, optJson) as string);
    assert.equal(wasmRes.code, nativeRes.code);
    assert.deepEqual(wasmRes.mappings, nativeRes.mappings);
  }

  const lex = rustNode.codeTokenize(html, 'html') as { tokens: Uint32Array };
  for (const mode of [0, 1, 2]) {
    assert.equal(rt.emitTokens(html, lex.tokens, mode), cppNode.emitTokens(html, lex.tokens, mode));
  }

  assert.equal(
    rt.applySourcePatches('<div>abcdef</div>', [{ start: 5, end: 8, text: 'XYZ' }]),
    cppNode.applySourcePatches('<div>abcdef</div>', JSON.stringify([{ start: 5, end: 8, text: 'XYZ' }])),
  );
  assert.deepEqual(rt.htmlTagScan(html), JSON.parse(cppNode.htmlTagScan(html) as unknown as string));
  assert.ok(rt.htmlAstIndex(html));
});
