import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  createNativeRuntime, ggbScriptScanFallback, ggbZipIndexFallback,
  inflateRawFallback, loadNativeLayer, nativeBinaryPath, zipCrc32Fallback,
} from '../src/index.ts';

const SAMPLE = resolve('fixtures/ggb-cube-and-sphere.ggb');
const SCRIPT_XML = `<geogebra><construction>
  <element type="numeric" label="a"><ggbscript val="SetValue[a, 5]" onUpdate="SetValue[b, a]"/></element>
  <element type="point3d" label="P"><javascript val="ggbApplet.setCoords('P', 1, 2, 3)"/></element>
</construction></geogebra>`;

test('native layers 0.2.0 已加载且导出 GGB 新函数', () => {
  const rust = loadNativeLayer('rust-core');
  const cpp = loadNativeLayer('cpp-render');
  assert.equal(rust.loaded, true, rust.error ?? '');
  assert.equal(cpp.loaded, true, cpp.error ?? '');
  assert.equal(rust.version, '0.2.0');
  assert.equal(cpp.version, '0.2.1');
  assert.equal(typeof (rust.module as any).ggbZipIndex, 'function');
  assert.equal(typeof (rust.module as any).ggbScriptScan, 'function');
  assert.equal(typeof (cpp.module as any).inflateRaw, 'function');
  assert.equal(typeof (cpp.module as any).zipCrc32, 'function');
});

test('Rust ZIP 索引与 TS 回退一致（官方 .ggb 样例）', async () => {
  if (!existsSync(SAMPLE)) return;
  const bytes = new Uint8Array(readFileSync(SAMPLE));
  const runtime = createNativeRuntime();
  const native = runtime.ggbZipIndex(bytes);
  const fallback = ggbZipIndexFallback(bytes);
  assert.deepEqual(native, fallback);
  assert.ok(native.some((entry) => entry.path === 'geogebra.xml' && entry.method === 8));
  assert.ok(runtime.describe().every((layer) => layer.loaded));
});

test('C++ inflateRaw / zipCrc32 与 TS 回退一致', async () => {
  if (!existsSync(SAMPLE)) return;
  const bytes = new Uint8Array(readFileSync(SAMPLE));
  const runtime = createNativeRuntime();
  const entry = runtime.ggbZipIndex(bytes).find((item) => item.path === 'geogebra.xml')!;
  const compressed = bytes.subarray(
    entry.localHeaderOffset + 30 + ((bytes[entry.localHeaderOffset + 26] | (bytes[entry.localHeaderOffset + 27] << 8)))
      + ((bytes[entry.localHeaderOffset + 28] | (bytes[entry.localHeaderOffset + 29] << 8))),
    entry.localHeaderOffset + 30 + ((bytes[entry.localHeaderOffset + 26] | (bytes[entry.localHeaderOffset + 27] << 8)))
      + ((bytes[entry.localHeaderOffset + 28] | (bytes[entry.localHeaderOffset + 29] << 8))) + entry.compressedSize,
  );
  const nativeOut = await runtime.inflateRaw(compressed);
  const fallbackOut = await inflateRawFallback(compressed);
  assert.deepEqual([...nativeOut], [...fallbackOut]);
  assert.equal(nativeOut.length, entry.uncompressedSize);
  assert.equal(runtime.zipCrc32(nativeOut), entry.crc32);
  assert.equal(zipCrc32Fallback(nativeOut), entry.crc32);
});

test('Rust 脚本扫描与 TS 回退一致（含 XML 实体）', () => {
  const runtime = createNativeRuntime();
  assert.deepEqual(runtime.ggbScriptScan(SCRIPT_XML), ggbScriptScanFallback(SCRIPT_XML));
  assert.equal(runtime.ggbScriptScan(SCRIPT_XML).length, 3);
  assert.deepEqual(createNativeRuntime({ forceFallback: true }).ggbScriptScan(SCRIPT_XML), ggbScriptScanFallback(SCRIPT_XML));
});
