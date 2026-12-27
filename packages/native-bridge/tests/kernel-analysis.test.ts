import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeCodeFallback, createNativeRuntime, sourceLineIndexFallback, utf8ValidFallback,
} from '../src/index.ts';

const SOURCE = `import * as THREE from 'three';
import { addEntity } from '@web3d/scene-model';
// 注释里的括号不参与校验 ( [
export const RADIUS: number = 2;
export function makeSphere() {
  const mesh = new THREE.Mesh();
  return mesh;
}
`;

test('Rust analyzeCode 与 TS 回退结果一致（导入 / 导出 / 符号 / 行数）', () => {
  const runtime = createNativeRuntime();
  const native = runtime.analyzeCode(SOURCE);
  const fallback = analyzeCodeFallback(SOURCE);
  assert.deepEqual(native, fallback);
  assert.equal(native.lines, 8);
  assert.deepEqual(native.imports, ['@web3d/scene-model', 'three']);
  assert.ok(native.exports.includes('RADIUS'));
  assert.ok(native.exports.includes('makeSphere'));
  assert.ok(native.symbols.includes('mesh'));
  assert.deepEqual(native.diagnostics, []);
});

test('Rust 未闭合括号 / 字符串诊断与回退一致', () => {
  const runtime = createNativeRuntime();
  const broken = 'const s = "abc;\nfunction f() {\n  return 1;\n';
  assert.deepEqual(runtime.analyzeCode(broken), analyzeCodeFallback(broken));
  assert.ok(runtime.analyzeCode(broken).diagnostics.length >= 2);
});

test('C++ sourceLineIndex / utf8Valid 与 TS 回退一致', () => {
  const runtime = createNativeRuntime();
  const text = '第一行\n第二行\n第三行';
  assert.deepEqual([...runtime.sourceLineIndex(text)], [...sourceLineIndexFallback(text)]);
  assert.equal(runtime.utf8Valid(text), true);
  assert.equal(utf8ValidFallback(text), true);
  assert.equal(runtime.utf8Valid('abc'), utf8ValidFallback('abc'));
});
