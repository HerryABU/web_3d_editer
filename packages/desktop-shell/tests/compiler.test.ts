import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createNativeRuntime } from '../../native-bridge/src/index.ts';
import { bundleVirtualNative, compileSourceNative } from '../src/main/compiler.ts';
import { resolveNodeRuntimeRoot } from '../src/main/vite-runtime.ts';

const runtimeRoot = resolveNodeRuntimeRoot();
const hasEsbuild = existsSync(join(runtimeRoot, 'lib', 'node_modules', 'esbuild', 'package.json'));

test(
  '原生编译内核：Rust 分析 + C++ 行索引 + Node 原生 esbuild（零 wasm）',
  { skip: hasEsbuild ? false : '内嵌 esbuild 运行时尚未构建（npm run build:node-runtime）' },
  async () => {
    const runtime = createNativeRuntime();
    const source = "import * as THREE from 'three';\n// 中文注释 ( [\nexport const radius: number = 2;\nexport const mesh = new THREE.Mesh();\n";
    const compiled = await compileSourceNative(source, runtime, { runtimeRoot });
    assert.doesNotMatch(compiled.js, /: number/);
    assert.match(compiled.js, /import \* as THREE from "three"/);
    assert.deepEqual(compiled.imports, ['three']);
    assert.deepEqual(compiled.exports, ['mesh', 'radius']);
    assert.deepEqual(compiled.diagnostics, []);
    assert.equal(compiled.lineCount, 4);
    assert.ok(compiled.nativeLayers.some((layer) => layer.startsWith('rust-core=')));
    assert.ok(compiled.nativeLayers.some((layer) => layer.startsWith('cpp-render=')));

    const bundled = await bundleVirtualNative([
      { path: 'main.ts', content: "import { value } from './util';\nexport const out: number = value;\n" },
      { path: 'util.ts', content: 'export const value = 42;\n' },
    ], 'main.ts', runtime, { runtimeRoot });
    assert.match(bundled.js, /42/);
    assert.deepEqual(bundled.inputs, ['main.ts', 'util.ts']);
    assert.ok(bundled.nativeLayers.length >= 2);
  },
);
