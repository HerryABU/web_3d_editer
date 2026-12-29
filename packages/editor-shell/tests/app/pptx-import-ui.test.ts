import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { syntheticPptx } from '../../../pptx-import/src/fixtures/synthetic-pptx.ts';
import { isPptxBytes, isPptxName, loadPptxProject } from '../../src/app/pptx-import.ts';

const src = (relative: string) => readFileSync(resolve(import.meta.dirname, '../../src', relative), 'utf8');

test('PPTX 导入入口在文件功能区可见且接受 .pptx', () => {
  assert.ok(src('layout/ribbon/tabs/FileTab.tsx').includes('data-import-pptx'));
  assert.ok(src('app/App.tsx').includes('.pptx'));
  assert.ok(isPptxName('课件.pptx'));
  assert.ok(!isPptxName('课件.ppt'));
  assert.ok(isPptxBytes(syntheticPptx()));
  assert.ok(!isPptxBytes(new TextEncoder().encode('plain text')));
});

test('PPTX 字节导入为可编辑 16:9 项目并保留转换后的 HTML 源码', async () => {
  const outcome = await loadPptxProject(syntheticPptx(), '课件演示.pptx', {
    engine: 'threejs', framework: 'react',
  });
  assert.equal(outcome.slideCount, 2);
  assert.equal(outcome.project.pages.length, 2);
  assert.equal(outcome.project.name, '课件演示');
  assert.equal(outcome.project.pages[0].canvas?.mode, 'free');
  assert.equal(outcome.project.pages[0].blocks[0].frame?.w, 960);
  assert.equal(outcome.project.sourceFiles?.length, 1);
  assert.ok(outcome.project.sourceFiles?.[0].content.includes('pub-canvas-sheet'));
  assert.match(outcome.message, /16:9 PPT 画布与 HTML\/CSS\/JS/);
});
