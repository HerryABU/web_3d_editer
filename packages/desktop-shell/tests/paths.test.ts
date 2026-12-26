import assert from 'node:assert/strict';
import test from 'node:test';
import { join, resolve } from 'node:path';
import { resolveDesktopPaths } from '../src/main/paths.ts';

test('resolveDesktopPaths defaults to the sibling editor-shell dist and preload.cjs', () => {
  const moduleDir = resolve('C:/repo/packages/desktop-shell/dist');
  const paths = resolveDesktopPaths({ moduleDir, env: {} });
  assert.equal(paths.editorDistDir, resolve('C:/repo/packages/editor-shell/dist'));
  assert.equal(paths.devServerUrl, null);
  assert.equal(paths.preloadPath, join(moduleDir, 'preload.cjs'));
  assert.equal(paths.nativeRoot, resolve('C:/repo/packages/native-bridge/native'));
});

test('resolveDesktopPaths honours env overrides and packaged resources directory', () => {
  const moduleDir = resolve('C:/repo/packages/desktop-shell/dist');
  const overridden = resolveDesktopPaths({
    moduleDir,
    env: { WEB3D_EDITOR_DIST: '  C:/custom/editor-dist  ', WEB3D_DEV_SERVER_URL: 'http://127.0.0.1:5173/' },
  });
  assert.equal(overridden.editorDistDir, resolve('C:/custom/editor-dist'));
  assert.equal(overridden.devServerUrl, 'http://127.0.0.1:5173/');

  const packaged = resolveDesktopPaths({
    moduleDir,
    env: { WEB3D_EDITOR_DIST: '   ' },
    isPackaged: true,
    resourcesPath: resolve('C:/Program Files/Web3D/resources'),
  });
  assert.equal(packaged.editorDistDir, join(resolve('C:/Program Files/Web3D/resources'), 'editor'));
  assert.equal(packaged.nativeRoot, join(resolve('C:/Program Files/Web3D/resources'), 'native'));

  const overriddenNative = resolveDesktopPaths({
    moduleDir,
    env: { WEB3D_NATIVE_ROOT: ' C:/custom/native ' },
  });
  assert.equal(overriddenNative.nativeRoot, resolve('C:/custom/native'));
});
