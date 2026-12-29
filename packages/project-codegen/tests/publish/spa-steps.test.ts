import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlankProject, type PageDocument } from '@web3d/project-model';
import { publishHtml, renderSpaStepOverview, SPA_STEP_SCRIPT, spaStepDescriptors } from '../../src/index.ts';

test('SPA 模式：页面展开为步骤清单，发布为单个 index.html 并带逐步导航', () => {
  const base = createBlankProject({ name: 'SPA 演示' });
  const pages: PageDocument[] = [
    { ...base.pages[0], id: 'p1', title: '步骤一', blocks: [] },
    { ...base.pages[0], id: 'p2', title: '步骤二', blocks: [] },
    { ...base.pages[0], id: 'p3', title: '步骤三', blocks: [] },
  ];
  const project = { ...base, pages, outputMode: 'spa' as const };
  const steps = spaStepDescriptors(project);
  assert.deepEqual(steps.map((item) => item.step), [1, 2, 3]);
  assert.deepEqual(steps.map((item) => item.title), ['步骤一', '步骤二', '步骤三']);
  const result = publishHtml(project, { format: 'multi-file' });
  assert.equal(result.format, 'single-file', 'SPA 始终输出单个 HTML');
  assert.equal(result.files.length, 1);
  assert.equal(result.files[0].path, 'index.html');
  const html = result.files[0].content;
  assert.ok(html.includes('data-spa="true"'));
  assert.ok(html.includes('data-spa-step="0"'));
  assert.ok(html.includes('data-spa-step="2"'));
  assert.ok(html.includes('spa-step-nav'));
  assert.ok(html.includes('data-spa-next'));
  assert.ok(html.includes('spa-steps-overview'));
});

test('SPA 多页成品具备 PPT 式树形大纲、逐层展开与跳转控件，且不重复输出放映栏', () => {
  const base = createBlankProject({ name: '树形课件' });
  const p1 = { ...base.pages[0], id: 'p1', title: '第一页', blocks: [] };
  const p2 = { ...base.pages[0], id: 'p2', title: '第二页', blocks: [] };
  const project = { ...base, pages: [p1, p2], outputMode: 'spa' as const };
  const html = publishHtml(project).files[0].content;
  assert.match(html, /<nav class="spa-steps-overview" data-spa-tree aria-label="SPA 树形大纲">/);
  assert.match(html, /data-spa-tree-expand="p1" aria-expanded="false"/);
  assert.match(html, /data-spa-tree-detail="p1" hidden>/);
  assert.match(html, /data-spa-tree-node="0"/);
  assert.match(html, /data-spa-expand-all/);
  assert.match(html, /data-spa-collapse-all/);
  assert.match(html, /<select data-spa-jump aria-label="跳转到指定步骤">/);
  assert.doesNotMatch(html, /class="pub-controls"/, 'SPA 模式不与 PPT 放映栏重复');
  assert.match(SPA_STEP_SCRIPT, /data-spa-tree-expand/);
  assert.match(SPA_STEP_SCRIPT, /data-spa-expand-all/);
  assert.match(SPA_STEP_SCRIPT, /jump\.addEventListener\('change'/);
  assert.match(renderSpaStepOverview(project), /data-spa-tree-page-link|data-spa-jump="0"/);
});

test('多 HTML 模式：保留多文件输出且无 SPA 导航脚本', () => {
  const base = createBlankProject({ name: '多页' });
  const project = {
    ...base,
    outputMode: 'multi-html' as const,
    pages: [
      { ...base.pages[0], id: 'p1', title: '第一页' },
      { ...base.pages[0], id: 'p2', title: '第二页' },
    ],
  };
  const result = publishHtml(project, { format: 'multi-file' });
  assert.equal(result.files.length, 4);
  assert.ok(result.files.some((file) => file.path === 'index.html'));
  assert.ok(result.files.some((file) => /^pages\/02-.*\.html$/.test(file.path)));
  assert.ok(!result.files[0].content.includes('data-spa="true"'));
});
