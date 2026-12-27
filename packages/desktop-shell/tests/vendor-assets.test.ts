import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readVendorAsset, resolveVendorAssetPath } from '../src/main/vendor-assets.ts';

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
