import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlankProject, defaultBlockFrame, FREE_SLIDE_CANVAS, type TextBlock } from '@web3d/project-model';
import { frameToPercentStyle, publishHtml, publishPdfSource } from '../../src/index.ts';

test('发布 HTML：16:9 自由画布输出绝对定位块与标题，保留原有文档流模式', () => {
  const base = createBlankProject({ name: 'PPT 画布' });
  const frame = { x: 640, y: 180, w: 480, h: 160, z: 5 };
  const block = {
    ...base.pages[0].blocks[0], id: 'b1', type: 'textbox', title: '标题', text: '自由拖动', dynamic: false, frame,
  } as TextBlock;
  const project = {
    ...base,
    pages: [{ ...base.pages[0], title: '第一页', canvas: { ...FREE_SLIDE_CANVAS }, blocks: [block] }],
  };
  assert.equal(frameToPercentStyle(frame), 'left:50%;top:25%;width:37.5%;height:22.2222%;z-index:5');
  const html = publishHtml(project, { includeGgbScripts: false }).files[0].content;
  assert.ok(html.includes('data-canvas="free"'));
  assert.ok(html.includes('pub-canvas-sheet'));
  assert.ok(html.includes('class="pub-canvas-item" style="left:50%;top:25%;width:37.5%;height:22.2222%;z-index:5"'));
  assert.ok(html.includes('自由拖动'));
  const pdf = publishPdfSource(project);
  assert.ok(pdf.includes('pub-canvas-sheet'));
  assert.ok(pdf.includes('@media print'));

  const flow = publishHtml({ ...project, pages: [{ ...project.pages[0], canvas: { ...FREE_SLIDE_CANVAS, mode: 'flow' } }] }).files[0].content;
  assert.ok(!flow.includes('data-canvas="free"'));
  assert.ok(flow.includes('<div class="pub-blocks blocks">'));
  assert.ok(defaultBlockFrame('scene3d').w > 0);
});
