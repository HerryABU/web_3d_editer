import assert from 'node:assert/strict';
import test from 'node:test';
import { currentDesktopBridge, resolveDesktopBridge } from '../src/app/desktop-bridge.ts';

test('resolveDesktopBridge rejects missing, spoofed or incomplete bridges', () => {
  assert.equal(resolveDesktopBridge(undefined), null);
  assert.equal(resolveDesktopBridge(null), null);
  assert.equal(resolveDesktopBridge('desktop'), null);
  assert.equal(resolveDesktopBridge({}), null);
  assert.equal(resolveDesktopBridge({ isDesktop: false, info: () => Promise.resolve({}) }), null);
  assert.equal(resolveDesktopBridge({ isDesktop: true }), null);
  assert.equal(resolveDesktopBridge({ isDesktop: true, info: 'not a function' }), null);
});

test('desktop bridge keeps renderPdf optional and only when provided as a function', () => {
  const info = () => Promise.resolve({ platform: 'win32', versions: { app: '0.1.0', electron: '40.8.5', chrome: '130', node: '22' } });
  const bare = resolveDesktopBridge({ isDesktop: true, info });
  assert.equal(bare?.renderPdf, undefined);
  const renderPdf = async () => new Uint8Array([37, 80, 68, 70]);
  const full = resolveDesktopBridge({ isDesktop: true, info, renderPdf });
  assert.equal(full?.renderPdf, renderPdf);
});

test('resolveDesktopBridge accepts the preload contract and currentDesktopBridge is browser-safe', () => {
  const info = { platform: 'win32', versions: { app: '0.1.0', electron: '40.8.5', chrome: '130', node: '22' } };
  const bridge = { isDesktop: true as const, info: () => Promise.resolve(info) };
  assert.equal(resolveDesktopBridge(bridge), bridge);
  assert.equal(currentDesktopBridge(), null, 'plain Node/browser context has no web3dDesktop bridge');
});

test('desktop bridge exposes thumbnail, native status and vendor asset hooks when present', () => {
  const info = () => Promise.resolve({ platform: 'win32', versions: { app: '0.1.0', electron: '40.8.5', chrome: '130', node: '22' } });
  const renderThumbnail = async () => ({ width: 2, height: 2, bgra: new Uint8Array(16) });
  const nativeInfo = async () => [];
  const readVendorAsset = async () => new Uint8Array([1]);
  const full = resolveDesktopBridge({ isDesktop: true, info, renderThumbnail, nativeInfo, readVendorAsset });
  assert.equal(full?.renderThumbnail, renderThumbnail);
  assert.equal(full?.nativeInfo, nativeInfo);
  assert.equal(full?.readVendorAsset, readVendorAsset);
  const legacy = resolveDesktopBridge({ isDesktop: true, info });
  assert.equal(legacy?.renderThumbnail, undefined);
  assert.equal(legacy?.nativeInfo, undefined);
  assert.equal(legacy?.readVendorAsset, undefined);
});
