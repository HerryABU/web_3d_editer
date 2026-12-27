import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import {
  downsampleRgbaFallback,
  fnv1a64HexFallback,
  loadNativeLayer,
  nativeBinaryPath,
  searchFilesFallback,
  searchTextFallback,
  validateDownsampleInput,
  type RustCoreNativeModule,
} from '../src/index.ts';
import { createNativeRuntime } from '../src/index.ts';

function rgba2x2(): Uint8Array {
  // 2×2：左上红、右上绿、左下蓝、右下白
  return new Uint8Array([
    255, 0, 0, 255,
    0, 255, 0, 255,
    0, 0, 255, 255,
    255, 255, 255, 255,
  ]);
}

test('fnv1a64HexFallback matches published FNV-1a 64 test vectors', () => {
  assert.equal(fnv1a64HexFallback(''), 'cbf29ce484222325');
  assert.equal(fnv1a64HexFallback('a'), 'af63dc4c8601ec8c');
  assert.equal(fnv1a64HexFallback('hello'), 'a430d84680aabd0b');
  assert.equal(fnv1a64HexFallback('foobar'), '85944171f73967e8');
  assert.equal(fnv1a64HexFallback('中文'), '514dcc99d8cadec5');
  assert.equal(fnv1a64HexFallback('中文').length, 16);
});

test('searchTextFallback reports 1-based line/column and trimmed previews', () => {
  const text = 'const total = 0;\r\n  let Total = total + 1;\nno match here';
  const hits = searchTextFallback(text, 'total', false);
  assert.deepEqual(hits, [
    { line: 1, column: 7, preview: 'const total = 0;' },
    { line: 2, column: 7, preview: 'let Total = total + 1;' },
    { line: 2, column: 15, preview: 'let Total = total + 1;' },
  ]);
  assert.equal(searchTextFallback(text, 'total', true).length, 2);
  assert.deepEqual(searchTextFallback(text, '', false), []);
});

test('searchFilesFallback limits hits per file and keeps file order', () => {
  const files = [
    { path: 'a.ts', text: 'x\nx\nx' },
    { path: 'b.ts', text: 'nothing' },
    { path: 'c.ts', text: 'x x' },
  ];
  const hits = searchFilesFallback(files, 'x', { maxHitsPerFile: 2 });
  assert.deepEqual(hits.map((hit) => `${hit.path}:${hit.line}:${hit.column}`), ['a.ts:1:1', 'a.ts:2:1', 'c.ts:1:1', 'c.ts:1:3']);
  assert.throws(() => searchFilesFallback(files, 'x', { maxHitsPerFile: 0 }), RangeError);
});

test('preview truncates to 120 characters without splitting surrogate pairs', () => {
  const longLine = `  ${'😀'.repeat(130)}target  `;
  const [hit] = searchTextFallback(longLine, 'target', true);
  assert.equal(hit.line, 1);
  assert.equal(hit.column, 2 + 130 * 2 + 1);
  assert.equal(Array.from(hit.preview).length, 120);
});

test('downsampleRgbaFallback averages each source region', () => {
  const out = downsampleRgbaFallback(2, 2, rgba2x2(), 1, 1);
  // (255+0+0+255)/4 = 127.5 → 128；绿/蓝同理
  assert.deepEqual(Array.from(out), [128, 128, 128, 255]);
  const identity = downsampleRgbaFallback(2, 2, rgba2x2(), 2, 2);
  assert.deepEqual(Array.from(identity), Array.from(rgba2x2()));
});

test('downsampleRgbaFallback uses integer box bounds for non-divisible sizes', () => {
  // 3×1 → 2×1：目标 0 覆盖源 [0,1)，目标 1 覆盖源 [1,3)
  const pixels = new Uint8Array([
    0, 0, 0, 255,
    60, 90, 120, 255,
    120, 150, 180, 255,
  ]);
  const out = downsampleRgbaFallback(3, 1, pixels, 2, 1);
  assert.deepEqual(Array.from(out), [0, 0, 0, 255, 90, 120, 150, 255]);
});

test('validateDownsampleInput rejects bad dimensions and short buffers', () => {
  assert.throws(() => validateDownsampleInput({ width: 0, height: 1, pixels: new Uint8Array(0), targetWidth: 1, targetHeight: 1 }), RangeError);
  assert.throws(() => validateDownsampleInput({ width: 2, height: 2, pixels: new Uint8Array(4), targetWidth: 1, targetHeight: 1 }), RangeError);
  assert.throws(() => validateDownsampleInput({ width: 1, height: 1, pixels: [] as unknown as Uint8Array, targetWidth: 1, targetHeight: 1 }), TypeError);
});

test('nativeBinaryPath resolves platform-arch directories and supports overrides', () => {
  const path = nativeBinaryPath('rust-core', { platform: 'win32', arch: 'x64', nativeRoot: 'C:/native-root' });
  assert.match(path.replace(/\\/g, '/'), /native-root\/win32-x64\/rust-core\.node$/);
  assert.match(nativeBinaryPath('cpp-render', { platform: 'darwin', arch: 'arm64', nativeRoot: '/opt/native' }).replace(/\\/g, '/'), /opt\/native\/darwin-arm64\/cpp-render\.node$/);
  assert.match(nativeBinaryPath('cpp-render', { binaryPath: '/tmp/custom.node' }).replace(/\\/g, '/'), /\/tmp\/custom\.node$/);
});

test('loadNativeLayer reports missing binaries without throwing', () => {
  const layer = loadNativeLayer('rust-core', { platform: 'win32', arch: 'x64', nativeRoot: 'Z:/definitely-missing-native-root' });
  assert.equal(layer.loaded, false);
  assert.equal(layer.module, null);
  assert.match(layer.error ?? '', /未找到原生二进制/);
  assert.equal(layer.language, 'rust');
  assert.equal(layer.binary, 'rust-core.node');
});

test('loadNativeLayer validates export shapes and reads addon versions', () => {
  const good = loadNativeLayer('rust-core', {
    platform: 'win32',
    arch: 'x64',
    requireModule: () => ({
      addonVersion: () => '0.1.0',
      fnv1a64Hex: (s: string) => s,
      searchText: () => [],
      htmlAstIndex: () => '{}',
    }),
  });
  assert.equal(good.loaded, true);
  assert.equal(good.version, '0.1.0');
  assert.equal(good.error, null);

  const missing = loadNativeLayer('cpp-render', {
    platform: 'win32',
    arch: 'x64',
    requireModule: () => ({ addonVersion: () => '0.1.0' }),
  });
  assert.equal(missing.loaded, false);
  assert.match(missing.error ?? '', /downsampleRgba/);

  const throwing = loadNativeLayer('cpp-render', {
    platform: 'win32',
    arch: 'x64',
    requireModule: () => { throw new Error('NODE_MODULE_VERSION mismatch'); },
  });
  assert.equal(throwing.loaded, false);
  assert.match(throwing.error ?? '', /NODE_MODULE_VERSION mismatch|加载原生模块失败/);

  const nonObject = loadNativeLayer('cpp-render', { requireModule: () => 42 });
  assert.equal(nonObject.loaded, false);
});

test('runtime falls back to TypeScript when native binaries are missing', () => {
  const runtime = createNativeRuntime({
    loader: { platform: 'win32', arch: 'x64', nativeRoot: 'Z:/definitely-missing-native-root' },
  });
  assert.equal(runtime.layers.length, 2);
  assert.ok(runtime.layers.every((layer) => layer.loaded === false && layer.error !== null));
  assert.equal(runtime.hashText('hello'), 'a430d84680aabd0b');
  assert.deepEqual(runtime.search([{ path: 'p.ts', text: 'aXb' }], 'x'), [{ path: 'p.ts', line: 1, column: 2, preview: 'aXb' }]);
  assert.deepEqual(Array.from(runtime.downsampleRgba(2, 2, rgba2x2(), 1, 1)), [128, 128, 128, 255]);
  assert.equal(runtime.describe().length, 2);
});

test('forceFallback skips native loading but reports the reason', () => {
  let called = 0;
  const runtime = createNativeRuntime({
    forceFallback: true,
    loader: { requireModule: () => { called += 1; return { downsampleRgba: () => new Uint8Array(4) }; } },
  });
  assert.equal(called, 0);
  assert.ok(runtime.layers.every((layer) => layer.loaded === false && layer.error === '原生加载已禁用'));
  assert.equal(runtime.hashText('a'), 'af63dc4c8601ec8c');
});

test('runtime delegates to native Rust and C++ modules when loaded', () => {
  const calls: string[] = [];
  const runtime = createNativeRuntime({
    loader: {
      platform: 'win32',
      arch: 'x64',
      requireModule: (binaryPath: string) => {
        if (binaryPath.endsWith('rust-core.node')) {
          return {
            addonVersion: () => '0.1.0',
            fnv1a64Hex: (input: string) => { calls.push(`hash:${input}`); return 'native-hash'; },
            searchText: (text: string, query: string, caseSensitive: boolean) => {
              calls.push(`search:${query}:${caseSensitive}`);
              return [{ line: 9, column: 3, preview: 'native-hit' }];
            },
            htmlAstIndex: () => '{}',
          };
        }
        return {
          addonVersion: () => '0.1.0',
          downsampleRgba: (w: number, h: number, _pixels: Uint8Array, tw: number, th: number) => {
            calls.push(`downsample:${w}x${h}->${tw}x${th}`);
            return new Uint8Array(tw * th * 4).fill(7);
          },
          applySourcePatches: () => '',
          htmlTagScan: () => '{}',
        };
      },
    },
  });
  assert.ok(runtime.layers.every((layer) => layer.loaded && layer.version === '0.1.0'));
  assert.equal(runtime.hashText('hello'), 'native-hash');
  assert.deepEqual(runtime.search([{ path: 'one.ts', text: 'a' }, { path: 'two.ts', text: 'b' }], 'hit', { caseSensitive: true, maxHitsPerFile: 1 }), [
    { path: 'one.ts', line: 9, column: 3, preview: 'native-hit' },
    { path: 'two.ts', line: 9, column: 3, preview: 'native-hit' },
  ]);
  const out = runtime.downsampleRgba(2, 2, rgba2x2(), 1, 1);
  assert.equal(out.length, 4);
  assert.equal(out[0], 7);
  assert.deepEqual(calls, ['hash:hello', 'search:hit:true', 'search:hit:true', 'downsample:2x2->1x1']);
});

test('runtime demotes a failing native layer and keeps serving TS fallbacks', () => {
  const runtime = createNativeRuntime({
    loader: {
      platform: 'win32',
      arch: 'x64',
      requireModule: (binaryPath: string) => {
        if (binaryPath.endsWith('rust-core.node')) {
          return {
            addonVersion: () => '0.1.0',
            fnv1a64Hex: () => { throw new Error('rust panic'); },
            searchText: () => [],
            htmlAstIndex: () => '{}',
          };
        }
        return {
          addonVersion: () => '0.1.0',
          downsampleRgba: () => new Uint8Array(3),
          applySourcePatches: () => '',
          htmlTagScan: () => '{}',
        };
      },
    },
  });
  assert.equal(runtime.hashText('hello'), 'a430d84680aabd0b');
  const rust = runtime.describe().find((layer) => layer.name === 'rust-core');
  assert.equal(rust?.loaded, false);
  assert.match(rust?.error ?? '', /原生调用失败/);
  // Rust 层降级后，搜索同样走 TS 回退
  assert.deepEqual(runtime.search([{ path: 'p.ts', text: 'x' }], 'x'), [{ path: 'p.ts', line: 1, column: 1, preview: 'x' }]);
  // C++ 返回长度错误 → 回退并标记
  assert.deepEqual(Array.from(runtime.downsampleRgba(2, 2, rgba2x2(), 1, 1)), [128, 128, 128, 255]);
  const cpp = runtime.describe().find((layer) => layer.name === 'cpp-render');
  assert.equal(cpp?.loaded, false);
  assert.match(cpp?.error ?? '', /原生调用失败/);
});

test('runtime rejects invalid arguments before touching native layers', () => {
  const runtime = createNativeRuntime({ forceFallback: true });
  assert.throws(() => runtime.hashText(1 as unknown as string), TypeError);
  assert.throws(() => runtime.search([], 'x', { maxHitsPerFile: -1 }), RangeError);
  assert.throws(() => runtime.downsampleRgba(2, 2, new Uint8Array(1), 1, 1), RangeError);
});

const builtCppBinary = nativeBinaryPath('cpp-render');
test(
  'built C++ addon loads and matches the TS fallback output',
  { skip: existsSync(builtCppBinary) ? false : 'cpp-render.node 尚未构建（npm run native:build）' },
  () => {
    const runtime = createNativeRuntime({ loader: { binaryPath: builtCppBinary } });
    const cpp = runtime.layers.find((layer) => layer.name === 'cpp-render');
    assert.equal(cpp?.loaded, true);
    assert.equal(cpp?.version, '0.3.0');
    const cases: Array<[number, number, number, number]> = [
      [2, 2, 1, 1],
      [3, 1, 2, 1],
      [7, 5, 3, 2],
      [5, 4, 5, 4],
      [9, 6, 2, 10],
    ];
    for (const [width, height, targetWidth, targetHeight] of cases) {
      const pixels = new Uint8Array(width * height * 4).map((_, index) => (index * 37 + 11) % 256);
      const native = runtime.downsampleRgba(width, height, pixels, targetWidth, targetHeight);
      const fallback = downsampleRgbaFallback(width, height, pixels, targetWidth, targetHeight);
      assert.deepEqual(Array.from(native), Array.from(fallback), `mismatch for ${width}x${height} -> ${targetWidth}x${targetHeight}`);
    }
    assert.throws(() => runtime.downsampleRgba(2, 2, new Uint8Array(3), 1, 1), RangeError);
    assert.equal(runtime.describe().find((layer) => layer.name === 'cpp-render')?.loaded, true);
  },
);

const builtRustBinary = nativeBinaryPath('rust-core');
test(
  'built Rust addon matches TS fallback for hashing and search',
  { skip: existsSync(builtRustBinary) ? false : 'rust-core.node 尚未构建（npm run native:build -- --only rust）' },
  () => {
    const layer = loadNativeLayer('rust-core', { binaryPath: builtRustBinary });
    assert.equal(layer.loaded, true, layer.error ?? '');
    assert.equal(layer.version, '0.4.0');
    const native = layer.module as RustCoreNativeModule;
    for (const input of ['', 'a', 'hello', 'foobar', '中文']) {
      assert.equal(native.fnv1a64Hex(input), fnv1a64HexFallback(input), `hash mismatch for ${JSON.stringify(input)}`);
    }
    const text = 'const total = 0;\r\n  let Total = total + 1;\nno match here';
    assert.deepEqual(native.searchText(text, 'total', false), searchTextFallback(text, 'total', false));
    assert.deepEqual(native.searchText(text, 'total', true), searchTextFallback(text, 'total', true));
    assert.deepEqual(native.searchText(text, '', false), []);
    const unicode = `  ${'😀'.repeat(130)}target  `;
    assert.deepEqual(native.searchText(unicode, 'target', true), searchTextFallback(unicode, 'target', true));
  },
);
