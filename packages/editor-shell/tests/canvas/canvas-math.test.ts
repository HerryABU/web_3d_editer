import test from 'node:test';
import assert from 'node:assert/strict';
import { SLIDE_HEIGHT, SLIDE_WIDTH, type BlockFrame } from '@web3d/project-model';
import {
  alignFrame, clampFrame, distributeFrames, fitCanvasScale, frameToCss, frameToPercent, nudgeFrame,
  resizeFrame, screenDeltaToCanvas, smartAlignFrame, snapFrame, snapFrameToGrid,
} from '../../src/layout/page-editor/canvas/canvas-math.ts';

const base: BlockFrame = { x: 100, y: 100, w: 300, h: 120, z: 1 };

test('缩放与屏幕差值换算', () => {
  assert.equal(fitCanvasScale(1400, 900), 1);
  assert.equal(fitCanvasScale(700, 400), 352 / 720);
  assert.deepEqual(screenDeltaToCanvas(120, 60, 0.5), { dx: 240, dy: 120 });
  assert.throws(() => screenDeltaToCanvas(1, 1, 0), RangeError);
});

test('拖动与边界限制', () => {
  assert.deepEqual(nudgeFrame(base, 20, -10), { ...base, x: 120, y: 90 });
  assert.deepEqual(clampFrame({ ...base, x: -50, y: 999 }), { ...base, x: 0, y: SLIDE_HEIGHT - 120 });
  assert.equal(frameToCss(base).zIndex, 1);
});

test('8 向缩放保持最小尺寸且不越出画布', () => {
  const se = resizeFrame(base, 'se', 80, 40);
  assert.deepEqual([se.x, se.y, se.w, se.h], [100, 100, 380, 160]);
  const nw = resizeFrame(base, 'nw', -500, -500);
  assert.deepEqual([nw.x, nw.y, nw.w, nw.h], [0, 0, 400, 220]);
  assert.ok(resizeFrame(base, 'e', -999, 0).w >= 60);
  assert.ok(resizeFrame(base, 's', 0, -999).h >= 36);
});

test('吸附参考线：对齐画布中心与其他块边缘，Alt 可跳过', () => {
  const other: BlockFrame = { x: 640, y: 200, w: 200, h: 100, z: 2 };
  const nearCenter = { ...base, x: 634 }; // 左边缘距画布中心 640 为 6px
  const snapped = snapFrame(nearCenter, [other], 6, true);
  assert.equal(snapped.frame.x, 640);
  assert.deepEqual(snapped.guides.vertical, [640]);
  const free = snapFrame(nearCenter, [other], 6, false);
  assert.equal(free.frame.x, 634);
  assert.deepEqual(free.guides.vertical, []);
});

test('对齐与百分比坐标', () => {
  assert.equal(alignFrame(base, 'centerH').x, (SLIDE_WIDTH - 300) / 2);
  assert.equal(alignFrame(base, 'bottom').y, SLIDE_HEIGHT - 120);
  assert.deepEqual(frameToPercent({ x: 640, y: 360, w: 640, h: 360, z: 3 }), {
    left: '50%', top: '50%', width: '50%', height: '50%', zIndex: 3,
  });
});

test('网格贴合、一键智能对齐与多对象等距分布', () => {
  const near = { x: 83, y: 97, w: 180, h: 56, z: 1 };
  assert.deepEqual([snapFrameToGrid(near).x, snapFrameToGrid(near).y], [80, 100]);
  const other = { x: 80, y: 300, w: 200, h: 60, z: 2 };
  const smart = smartAlignFrame(near, [other]);
  assert.equal(smart.frame.x, 80);
  assert.deepEqual(smart.guides.vertical, [80]);
  const far = { x: 333, y: 417, w: 180, h: 56, z: 1 };
  assert.equal(smartAlignFrame(far, []).frame.x, 340);
  const distributed = distributeFrames([
    { x: 0, y: 10, w: 40, h: 40, z: 1 },
    { x: 10, y: 20, w: 40, h: 40, z: 2 },
    { x: 400, y: 30, w: 40, h: 40, z: 3 },
  ], 'h');
  assert.deepEqual(distributed.map((frame) => frame.x), [0, 200, 400]);
});
