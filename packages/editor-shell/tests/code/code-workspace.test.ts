import test from 'node:test';
import assert from 'node:assert/strict';
import { inlineCompiledHtml } from '../../src/layout/code/compiled-preview.ts';

test('编译产物预览：内联 Vite 产出的 JS / CSS，保留原始 HTML 结构', () => {
  const html = inlineCompiledHtml([
    { path: 'index.html', content: '<!doctype html><html><head><link rel="stylesheet" crossorigin href="/assets/index.css"></head><body><div id="app"></div><script type="module" crossorigin src="/assets/index.js"></script></body></html>' },
    { path: 'assets/index.css', content: 'body{color:red}' },
    { path: 'assets/index.js', content: 'console.log("compiled")' },
  ]);
  assert.ok(html);
  assert.ok(html.includes('<style>'));
  assert.ok(html.includes('body{color:red}'));
  assert.ok(html.includes('<script type="module">'));
  assert.ok(html.includes('console.log("compiled")'));
  assert.ok(!html.includes('src="/assets/index.js"'));
  assert.equal(inlineCompiledHtml([{ path: 'assets/index.js', content: '' }]), null);
});
