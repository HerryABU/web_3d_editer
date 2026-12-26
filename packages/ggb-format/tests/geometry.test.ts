import test from 'node:test';
import assert from 'node:assert/strict';
import {
  conicEquationText, createLabelAllocator, editorToGgb, formatQuadricNumber, ggbToEditor, hexToRgb,
  isValidGgbLabel, parseQuadricMatrix, rgbToHex, sphereFromQuadric, sphereQuadric,
} from '../src/index.ts';

test('quadric：球面矩阵与球心 / 半径互相转换', () => {
  const { matrix, attrs } = sphereQuadric([1.5, -2, 3], 2.5);
  assert.deepEqual(matrix, [1, 1, 1, 1.5 * 1.5 + 4 + 9 - 6.25, 0, 0, 0, -1.5, 2, -3]);
  assert.equal(attrs.A7, '-1.5');
  const decoded = sphereFromQuadric(parseQuadricMatrix(attrs));
  assert.ok(decoded);
  assert.ok(Math.abs(decoded.center[0] - 1.5) < 1e-9);
  assert.ok(Math.abs(decoded.center[1] + 2) < 1e-9);
  assert.ok(Math.abs(decoded.center[2] - 3) < 1e-9);
  assert.ok(Math.abs(decoded.radius - 2.5) < 1e-9);
});

test('quadric：非球面（椭球 / 双曲面 / 缺项）返回 null', () => {
  assert.equal(sphereFromQuadric([1, 2, 1, -1, 0, 0, 0, 0, 0, 0]), null);
  assert.equal(sphereFromQuadric([1, 1, -1, 0, 0, 0, 0, 0, 0, 0]), null);
  assert.equal(sphereFromQuadric([1, 1, 1, 1, 0.5, 0, 0, 0, 0, 0]), null);
  assert.equal(sphereFromQuadric([1, 1, 1, 1, 0, 0, 0, 0, 0, 0]), null);
  assert.equal(sphereFromQuadric([1, 1, 1, 0]), null);
  assert.equal(parseQuadricMatrix({ A0: '1', A1: 'bad', A3: '4' })[1], 0);
  assert.equal(parseQuadricMatrix({})[3], 0);
});

test('conic：圆的方程文本', () => {
  // 圆心 (3, 4)、半径 5：x² + y² - 6x - 8y + 0 = 0
  assert.equal(conicEquationText([1, 1, 0, 0, -3, -4]), '(x - 3)² + (y - 4)² = 25');
  assert.equal(conicEquationText([1, 2, 0, 0, 0, 0]), null);
  assert.equal(conicEquationText([1, 1, 1, 0, 0, 0]), null);
});

test('坐标：编辑器 ↔ GeoGebra 往返一致', () => {
  const ggb: [number, number, number] = [1, 2, 3];
  const editor = ggbToEditor(ggb);
  assert.deepEqual(editor, [1, 3, -2]);
  assert.deepEqual(editorToGgb(editor), ggb);
});

test('标签分配与颜色转换', () => {
  const labels = createLabelAllocator(['a'], ['x']);
  assert.equal(labels.claim('a'), 'a_2');
  assert.equal(labels.claim('a'), 'a_3');
  assert.equal(labels.next('T'), 'T1');
  assert.equal(labels.next('T'), 'T2');
  assert.equal(labels.has('x'), true);
  assert.equal(isValidGgbLabel('a_1'), true);
  assert.equal(isValidGgbLabel('α'), true);
  assert.equal(isValidGgbLabel('1a'), false);
  assert.equal(isValidGgbLabel('a b'), false);
  assert.deepEqual(rgbToHex({ r: 255, g: 136, b: 0 }), '#ff8800');
  assert.deepEqual(hexToRgb('#f80'), { r: 255, g: 136, b: 0 });
  assert.deepEqual(hexToRgb('#7aa2f7'), { r: 122, g: 162, b: 247 });
  assert.equal(hexToRgb('rgb(1,2,3)'), null);
  assert.equal(formatQuadricNumber(33.10999999999999), '33.11');
  assert.equal(formatQuadricNumber(-0), '0');
});
