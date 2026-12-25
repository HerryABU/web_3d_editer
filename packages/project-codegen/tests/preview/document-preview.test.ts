import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, updatePage } from '@web3d/project-model';
import { renderDocumentPreviewHtml } from '../../src/index.ts';

test('document preview renders every page as a hidden slide with navigation', () => {
  const project = createProject({ mode: 'document', framework: 'vue', name: 'preview-demo' });
  const html = renderDocumentPreviewHtml(project);
  assert.equal((html.match(/class="slide-sheet"/g) || []).length, project.pages.length);
  assert.match(html, /data-action="next"/);
  assert.match(html, /data-action="prev"/);
  assert.match(html, /id="preview-counter"/);
  assert.match(html, /季度方案汇报/);
  assert.doesNotMatch(html, /\beval\s*\(|new Function/);
});

test('document preview escapes page text before inlining into HTML', () => {
  const base = createProject({ mode: 'document', framework: 'react', name: '<b>report</b>' });
  const pages = updatePage(base.pages, base.pages[0].id, { title: '<img src=x onerror=alert(1)>', subtitle: 'a & b "c"' });
  const html = renderDocumentPreviewHtml({ ...base, pages });
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /&lt;b&gt;report&lt;\/b&gt;/);
  assert.match(html, /a &amp; b &quot;c&quot;/);
});
