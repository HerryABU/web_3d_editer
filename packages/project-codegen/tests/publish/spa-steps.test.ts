import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlankProject, type PageDocument } from '@web3d/project-model';
import { publishHtml, spaStepDescriptors } from '../../src/index.ts';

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
  assert.equal(result.files.length, 5);
  assert.ok(result.files.some((file) => file.path === 'index.html'));
  assert.ok(result.files.some((file) => /^pages\/02-.*\.html$/.test(file.path)));
  assert.ok(!result.files[0].content.includes('data-spa="true"'));
});
