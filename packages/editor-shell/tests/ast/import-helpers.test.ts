import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBoundedImportAssets, inferImportCategory, normalizeDirRelativePath, pickClientEntryPath,
} from '../../src/layout/ast/import-helpers.ts';

test('文件夹相对路径规范化：保留 .git / node_modules / 点目录根名，普通外层目录去顶层', () => {
  assert.equal(normalizeDirRelativePath('myproj/src/index.html', true), 'src/index.html');
  assert.equal(normalizeDirRelativePath('myproj/index.html', true), 'index.html');
  assert.equal(normalizeDirRelativePath('.git/config', true), '.git/config');
  assert.equal(normalizeDirRelativePath('.github/workflows/ci.yml', true), '.github/workflows/ci.yml');
  assert.equal(normalizeDirRelativePath('node_modules/pkg/index.js', true), 'node_modules/pkg/index.js');
  assert.equal(normalizeDirRelativePath('myproj/.git/HEAD', true), '.git/HEAD');
  assert.equal(normalizeDirRelativePath('single.html', true), 'single.html');
});

test('导入入口与资产子集：无 HTML 返回 null，bounded 资产包含入口且限制 CSS/JS 数量', () => {
  assert.equal(pickClientEntryPath(['a.html', '.git/config']), 'a.html');
  assert.equal(pickClientEntryPath(['.git/config', 'package.json']), null);

  const all = [
    { path: 'sub/index.html', content: '<div>x</div>' },
    ...Array.from({ length: 200 }, (_, i) => ({ path: `node_modules/p${i}/style.css`, content: '.x{color:red}' })),
    ...Array.from({ length: 200 }, (_, i) => ({ path: `node_modules/p${i}/index.js`, content: 'module.exports=1' })),
  ];
  const bounded = buildBoundedImportAssets(all, 'sub/index.html');
  assert.equal(bounded[0].path, 'sub/index.html');
  assert.ok(bounded.filter((b) => b.path.endsWith('.css')).length <= 60);
  assert.ok(bounded.filter((b) => b.path.endsWith('.js')).length <= 60);
  assert.equal(inferImportCategory('.git/HEAD'), 'git');
  assert.equal(inferImportCategory('node_modules/a/b.css'), 'node_modules');
  assert.equal(inferImportCategory('.vscode/settings.json'), 'dot');
});
