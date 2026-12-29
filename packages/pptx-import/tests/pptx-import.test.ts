import test from 'node:test';
import assert from 'node:assert/strict';
import { importPptx } from '../src/index.ts';
import { syntheticPptx } from '../src/fixtures/synthetic-pptx.ts';

test('PPTX 导入转换为 16:9 PPT 画布块与独立 HTML/CSS/JS', async () => {
  const result = await importPptx(syntheticPptx(), '课件演示');
  assert.equal(result.slideCount, 2);
  assert.equal(result.warnings.length, 0);
  assert.equal(result.project.pages.length, 2);
  assert.equal(result.project.pages[0].title, '三维动画演示');
  assert.equal(result.project.pages[0].canvas?.mode, 'free');
  const kinds = result.project.pages[0].blocks.map((b) => b.type);
  assert.ok(kinds.includes('heading'));
  assert.ok(kinds.includes('textbox'));
  assert.ok(kinds.includes('shape'));
  const heading = result.project.pages[0].blocks.find((b) => b.type === 'heading');
  assert.deepEqual(heading?.frame, { x: 96, y: 48, w: 960, h: 120, z: 1 });
  const image = result.project.pages[1].blocks.find((b) => b.type === 'image');
  assert.ok(image && image.type === 'image' && image.src?.startsWith('data:image/png;base64,'));
  assert.ok(result.html.includes('三维动画演示'));
  assert.ok(result.html.includes('pub-canvas-sheet'));
  assert.ok(result.html.includes('data:image/png;base64,'));
  assert.ok(result.html.includes('/* ===== html publish ===== */'));
});

test('非 ZIP 内容被拒绝并给出清晰错误', async () => {
  await assert.rejects(async () => importPptx(new TextEncoder().encode('not a pptx')), /不是有效的 \.pptx 文件/);
});
