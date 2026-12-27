import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createNativeRuntime, nativeBinaryPath } from '@web3d/native-bridge';
import { createAstKernel } from '../src/main/ast-kernel.ts';

const nativeReady = existsSync(nativeBinaryPath('rust-core')) && existsSync(nativeBinaryPath('cpp-render'));

test('Node/V8 AST 内核调度 Rust 索引 + C++ 扫描与补丁', { skip: nativeReady ? false : '原生二进制尚未构建' }, () => {
  const kernel = createAstKernel(createNativeRuntime());
  const source = '<!DOCTYPE html><html><body><div id="app" class="card"><p>中文😀内容</p></div></body></html>';
  const parsed = kernel.parse(source);
  assert.ok(parsed.nodes.length >= 5);
  assert.ok(parsed.kernel.rustNodes >= 4);
  assert.ok(parsed.kernel.cppTags >= 4);
  assert.ok(parsed.kernel.nativeLayers.some((name) => name.includes('rust-core=')));
  assert.ok(parsed.kernel.nativeLayers.some((name) => name.includes('cpp-render=')));

  const div = parsed.nodes.find((n) => n.name === 'div')!;
  const edited = kernel.edit(source, { type: 'set-attr', id: div.id, name: 'data-kernel', value: 'rust-cpp-node' });
  assert.equal(edited.cppApplied, true);
  assert.ok(edited.source.includes('data-kernel="rust-cpp-node"'));
  assert.ok(edited.ast.nodes.some((n) => n.attrs.some((a) => a.name === 'data-kernel')));
  assert.equal(edited.description, '为 div 添加 data-kernel 属性');
});
