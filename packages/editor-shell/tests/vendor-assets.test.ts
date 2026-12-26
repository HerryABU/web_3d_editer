import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveDesktopBridge } from '../src/app/desktop-bridge.ts';
import { bytesToBase64, loadVendorBase64, loadVendorBytes, loadVendorText } from '../src/app/vendor-assets.ts';

test('bytesToBase64 encodes small and multi-chunk payloads', () => {
  assert.equal(bytesToBase64(new Uint8Array([0x61, 0x62, 0x63])), 'YWJj');
  const big = new Uint8Array(40000).fill(0x41);
  const encoded = bytesToBase64(big);
  assert.equal(encoded.length, Math.ceil(40000 / 3) * 4);
  assert.equal(Buffer.from(encoded, 'base64').length, 40000);
  assert.equal(Buffer.from(encoded, 'base64')[39999], 0x41);
});

test('loadVendorBytes prefers the desktop bridge whitelisted reader', async () => {
  const requested: string[] = [];
  const payload = new TextEncoder().encode('export const three = 1;');
  const bridge = resolveDesktopBridge({
    isDesktop: true,
    info: () => Promise.resolve({ platform: 'win32', versions: { app: '0.1.0', electron: '40.8.5', chrome: '130', node: '22' } }),
    readVendorAsset: async (file: string) => { requested.push(file); return payload; },
  });
  assert.ok(bridge);
  assert.deepEqual(await loadVendorBytes('three.mjs', bridge), payload);
  assert.equal(await loadVendorText('three.mjs', bridge), 'export const three = 1;');
  assert.equal(await loadVendorBase64('three.mjs', bridge), Buffer.from(payload).toString('base64'));
  assert.deepEqual(requested, ['three.mjs', 'three.mjs', 'three.mjs']);

  const emptyBridge = resolveDesktopBridge({
    isDesktop: true,
    info: () => Promise.resolve({ platform: 'win32', versions: { app: '0.1.0', electron: '40.8.5', chrome: '130', node: '22' } }),
    readVendorAsset: async () => null as unknown as Uint8Array,
  });
  await assert.rejects(() => loadVendorBytes('three.mjs', emptyBridge), /桌面壳未返回 vendor 资源/);
});

test('loadVendorBytes falls back to relative fetch outside the desktop shell', async () => {
  const originalFetch = globalThis.fetch;
  const requested: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    requested.push(String(input));
    return {
      ok: true,
      status: 200,
      arrayBuffer: async () => new TextEncoder().encode('export default 1;').buffer,
    } as Response;
  }) as typeof fetch;
  try {
    const bytes = await loadVendorBytes('rapier.mjs', null);
    assert.equal(new TextDecoder().decode(bytes), 'export default 1;');
    assert.deepEqual(requested, ['./vendor/rapier.mjs']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
