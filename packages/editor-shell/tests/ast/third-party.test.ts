import test from 'node:test';
import assert from 'node:assert/strict';
import { importThirdPartyHtml } from '@web3d/web-source-parser';
import { projectFromThirdPartyHtml } from '../../src/app/third-party-import.ts';
import { flattenAstRows } from '../../src/layout/ast/ast-tree.tsx';

test('第三方 HTML 导入可映射为 16:9 自由画布页面并保留原始源码', () => {
  const html = '<!DOCTYPE html><html><head><title>教师工具</title><link rel="stylesheet" href="app.css"></head>'
    + '<body><div id="app"><h1>随机点名</h1><p>点名工具说明</p><button @click="start">开始</button><input type="range" name="speed" min="1" max="9"></div></body></html>';
  const imported = importThirdPartyHtml([
    { path: 'index.html', content: html },
    { path: 'app.css', content: '.btn { color: #165DFF; }' },
  ]);
  const project = projectFromThirdPartyHtml(imported, { framework: 'vue', engine: 'threejs' });
  assert.equal(project.name, '教师工具');
  assert.equal(project.outputMode, 'multi-html');
  assert.equal(project.pages.length, 1);
  assert.equal(project.pages[0].canvas?.width, 1280);
  assert.equal(project.pages[0].canvas?.height, 720);
  assert.ok(project.pages[0].blocks.some((b) => b.type === 'heading'));
  assert.ok(project.pages[0].blocks.some((b) => b.type === 'button'));
  assert.ok(project.pages[0].blocks.some((b) => b.type === 'slider'));
  assert.ok(project.sourceFiles?.some((f) => f.path === 'app.css' && f.content.includes('#165DFF')));
  assert.ok(project.sourceFiles?.some((f) => f.path === 'index.html' && f.content === html));

  const { rows, truncated } = flattenAstRows(imported.ast, 10000);
  assert.ok(rows.length >= 8);
  assert.equal(truncated, false);
  assert.equal(flattenAstRows(imported.ast, 3).truncated, true);
});
