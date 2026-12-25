import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMainWindowOptions } from '../src/main/window-options.ts';

test('main window options keep context isolation, sandbox and disabled node integration', () => {
  const options = buildMainWindowOptions({ preloadPath: 'C:/app/preload.cjs' });
  assert.equal(options.width, 1440);
  assert.equal(options.height, 900);
  assert.equal(options.minWidth, 1100);
  assert.equal(options.show, false);
  assert.equal(options.title, 'Web3D Studio');
  assert.equal(options.backgroundColor, '#171b24');
  assert.equal(options.icon, undefined);
  assert.deepEqual(options.webPreferences, {
    preload: 'C:/app/preload.cjs',
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    spellcheck: false,
    webSecurity: true,
  });
});

test('main window options allow overrides and optional icon', () => {
  const options = buildMainWindowOptions({ preloadPath: 'preload.cjs', title: '自定义', width: 1280, height: 720, icon: 'icon.png' });
  assert.equal(options.title, '自定义');
  assert.equal(options.width, 1280);
  assert.equal(options.height, 720);
  assert.equal(options.icon, 'icon.png');
});
