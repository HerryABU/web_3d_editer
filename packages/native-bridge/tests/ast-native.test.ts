import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createNativeRuntime, nativeBinaryPath } from '../src/index.ts';
import { htmlAstIndexFallback, applySourcePatchesFallback, htmlTagScanFallback } from '../src/ast/fallback.ts';

const hasNative = existsSync(nativeBinaryPath('rust-core')) && existsSync(nativeBinaryPath('cpp-render'));
const runtime = createNativeRuntime();

test('AST 三层内核：Rust 索引与 TS 回退一致，C++ 补丁与 TS 回退一致', { skip: hasNative ? false : '原生二进制尚未构建' }, () => {
  const source = '<!DOCTYPE html><html lang="zh-CN"><body><div class="card" data-x=123><p>中文😀内容</p><button @click="go">运行</button></div></body></html>';
  const nativeIndex = runtime.htmlAstIndex(source);
  const fallbackIndex = htmlAstIndexFallback(source);
  assert.equal(nativeIndex.stats.nodes, fallbackIndex.stats.nodes);
  assert.equal(nativeIndex.stats.maxDepth, fallbackIndex.stats.maxDepth);
  assert.deepEqual(
    nativeIndex.nodes.map((n) => [n.name, n.start, n.end, n.attrs.map((a) => a.name)]),
    fallbackIndex.nodes.map((n) => [n.name, n.start, n.end, n.attrs.map((a) => a.name)]),
  );
  const nativeScan = runtime.htmlTagScan(source);
  const fallbackScan = htmlTagScanFallback(source);
  assert.equal(nativeScan.tags, fallbackScan.tags);
  assert.equal(nativeScan.maxDepth, fallbackScan.maxDepth);

  const patches = [{ start: source.indexOf('中文'), end: source.indexOf('中文') + '中文😀'.length, text: '新文本😀' }];
  assert.equal(runtime.applySourcePatches(source, patches), applySourcePatchesFallback(source, patches));
  assert.ok(runtime.applySourcePatches(source, patches).includes('<p>新文本😀内容</p>'));
  assert.ok(runtime.describe().every((layer) => layer.loaded));
  assert.throws(() => runtime.applySourcePatches(source, [{ start: 0, end: source.length + 10, text: 'x' }]));
});

test('TS 回退层独立可用（无原生二进制时仍可工作）', () => {
  const offline = createNativeRuntime({ forceFallback: true });
  const source = '<section><h1>标题</h1></section>';
  assert.equal(offline.htmlAstIndex(source).stats.nodes, 2);
  assert.equal(offline.htmlTagScan(source).tags, 2);
  const titleStart = source.indexOf('标题');
  assert.equal(offline.applySourcePatches(source, [{ start: titleStart, end: titleStart + 2, text: '新' }]), '<section><h1>新</h1></section>');
});
