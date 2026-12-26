import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  readVendorAsset, readVendorWasm, resolveVendorAssetPath, resolveVendorWasmPath,
} from '../src/main/vendor-assets.ts';

test('vendor wasm path resolves inside editor dist vendor directory', () => {
  const dir = join('C:', 'app', 'editor');
  assert.equal(resolveVendorWasmPath(dir), join(dir, 'vendor', 'esbuild.wasm'));
  assert.throws(() => resolveVendorWasmPath(dir, '../main.cjs'), /Unsupported vendor asset/);
  assert.throws(() => resolveVendorWasmPath(dir, 'three.mjs'), /Unsupported vendor asset/);
});

test('readVendorWasm returns the exact file bytes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'web3d-vendor-'));
  try {
    mkdirSync(join(dir, 'vendor'));
    writeFileSync(join(dir, 'vendor', 'esbuild.wasm'), Buffer.from([0, 97, 115, 109, 1]));
    const bytes = await readVendorWasm(dir);
    assert.deepEqual(Array.from(bytes), [0, 97, 115, 109, 1]);
    await assert.rejects(() => readVendorWasm(join(dir, 'missing')), /ENOENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('vendor 3D runtime assets resolve only inside the whitelist', () => {
  const dir = join('C:', 'app', 'editor');
  for (const file of ['three.mjs', 'babylon.mjs', 'rapier.mjs', 'havok.mjs', 'havok.wasm']) {
    assert.equal(resolveVendorAssetPath(dir, file), join(dir, 'vendor', file));
  }
  assert.throws(() => resolveVendorAssetPath(dir, 'esbuild.wasm'), /Unsupported vendor asset/);
  assert.throws(() => resolveVendorAssetPath(dir, '../main.cjs'), /Unsupported vendor asset/);
  assert.throws(() => resolveVendorAssetPath(dir, 'three.mjs/../../x'), /Unsupported vendor asset/);
});

test('readVendorAsset returns bytes for whitelisted runtime bundles', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'web3d-vendor-asset-'));
  try {
    mkdirSync(join(dir, 'vendor'));
    writeFileSync(join(dir, 'vendor', 'three.mjs'), 'export const THREE = 1;');
    const bytes = await readVendorAsset(dir, 'three.mjs');
    assert.equal(new TextDecoder().decode(bytes), 'export const THREE = 1;');
    await assert.rejects(() => readVendorAsset(dir, 'unknown.mjs'), /Unsupported vendor asset/);
    await assert.rejects(() => readVendorAsset(dir, 'babylon.mjs'), /ENOENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
