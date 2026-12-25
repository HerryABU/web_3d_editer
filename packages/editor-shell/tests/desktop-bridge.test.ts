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

test('resolveDesktopBridge accepts the preload contract and currentDesktopBridge is browser-safe', () => {
  const info = { platform: 'win32', versions: { app: '0.1.0', electron: '40.8.5', chrome: '130', node: '22' } };
  const bridge = { isDesktop: true as const, info: () => Promise.resolve(info) };
  assert.equal(resolveDesktopBridge(bridge), bridge);
  assert.equal(currentDesktopBridge(), null, 'plain Node/browser context has no web3dDesktop bridge');
});
