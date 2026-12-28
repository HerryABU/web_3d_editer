import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPage, blankPage, coerceProject, createBlankProject, defaultBlockFrame,
  sanitizeBlockFrame, sanitizePageCanvas, SLIDE_HEIGHT, SLIDE_WIDTH, updatePage,
} from '../../src/index.ts';

test('空白页默认为固定 16:9 自由画布', () => {
  const page = blankPage('project');
  assert.deepEqual(page.canvas, { width: 1280, height: 720, mode: 'free' });
  assert.equal(SLIDE_WIDTH / SLIDE_HEIGHT, 16 / 9);
  const project = createBlankProject({ mode: 'demo' });
  assert.equal(project.pages[0].canvas?.mode, 'free');
  const { page: added } = addPage(project.pages, { title: '第二页' });
  assert.deepEqual(added.canvas, page.canvas);
});

test('默认块坐标与清洗：错开、限制在画布内、拒绝非法画布', () => {
  const a = defaultBlockFrame('textbox', 0, 1);
  const b = defaultBlockFrame('textbox', 1, 2);
  assert.ok(a.x < b.x && a.y < b.y);
  const clamped = sanitizeBlockFrame({ x: -20, y: 710, w: 9999, h: 10, z: 20 });
  assert.equal(clamped!.x, 0);
  assert.equal(clamped!.w, SLIDE_WIDTH);
  assert.equal(clamped!.h, 28);
  assert.equal(clamped!.y, SLIDE_HEIGHT - 28);
  assert.equal(clamped!.z, 20);
  assert.equal(sanitizePageCanvas({ mode: 'free' })?.width, SLIDE_WIDTH);
  assert.equal(sanitizePageCanvas({ mode: 'flow' })?.mode, 'free', '旧文档流归一为 PPT 画布');
  assert.equal(sanitizePageCanvas({ mode: 'other' }), undefined);
});

test('coerceProject 保留合法画布与块坐标，清洗越界值', () => {
  const project = createBlankProject({ name: '画布项目' });
  const withFrame = updatePage(project.pages, project.pages[0].id, {
    canvas: { width: 1280, height: 720, mode: 'free' },
  });
  const raw = {
    ...project,
    pages: [{
      ...withFrame[0],
      blocks: [{ ...project.pages[0].blocks[0], id: 'b1', type: 'textbox', title: '', text: 'hi', dynamic: false, frame: { x: 120, y: 90, w: 300, h: 120, z: 3 } }],
    }],
  };
  const coerced = coerceProject(raw)!;
  assert.deepEqual(coerced.pages[0].canvas, { width: 1280, height: 720, mode: 'free' });
  assert.deepEqual(coerced.pages[0].blocks[0].frame, { x: 120, y: 90, w: 300, h: 120, z: 3 });
});

test('旧版 Word 文档流项目加载后统一变成 PPT 画布，缺坐标块自动补默认坐标', () => {
  const project = createBlankProject({ name: '旧项目' });
  const legacy = {
    ...project,
    pages: [{
      ...project.pages[0],
      canvas: { width: 1280, height: 720, mode: 'flow' },
      blocks: [
        { ...project.pages[0].blocks[0], id: 'b1', type: 'heading', title: '', text: '标题', dynamic: false },
        { ...project.pages[0].blocks[0], id: 'b2', type: 'paragraph', title: '', text: '正文', dynamic: false },
      ],
    }],
  };
  const coerced = coerceProject(legacy)!;
  assert.deepEqual(coerced.pages[0].canvas, { width: 1280, height: 720, mode: 'free' });
  assert.deepEqual(coerced.pages[0].blocks[0].frame, defaultBlockFrame('heading', 0, 1));
  assert.deepEqual(coerced.pages[0].blocks[1].frame, defaultBlockFrame('paragraph', 1, 2));
  const updated = updatePage(project.pages, project.pages[0].id, { canvas: { width: 1280, height: 720, mode: 'flow' } });
  assert.equal(updated[0].canvas?.mode, 'free');
});
