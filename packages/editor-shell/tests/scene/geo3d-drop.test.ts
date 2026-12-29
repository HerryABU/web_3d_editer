import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultScene } from '@web3d/scene-model';
import {
  applyGeo3dAnimation, dropGeo3dShape, geo3dRuntimeScript, updateGeo3dShape,
} from '../../src/app/geo3d-drop.ts';

test('投放参数图形创建精确 AST 组件与可渲染三角网格', () => {
  const base = createDefaultScene('threejs');
  const result = dropGeo3dShape(base, 'point-helix', { a: 2 });
  const entity = result.scene.entities[result.entityId];
  assert.ok(entity.components.geo3d);
  assert.equal(entity.components.geo3d?.presetId, 'point-helix');
  assert.equal(entity.components.geo3d?.parameters.a, 2);
  assert.equal(entity.components.mesh?.shape, 'custom');
  const vertices = JSON.parse(entity.components.mesh?.vertices || '[]') as number[];
  assert.ok(vertices.length > 0 && vertices.length % 9 === 0);
  assert.deepEqual(entity.components.transform?.position, [2, 0, 0]);
  assert.ok(result.triangleCount >= 8);
  assert.ok(result.nodeCount > 0);
});

test('参数滑块更新重新编译 AST 与顶点，动画按导数推进位置', () => {
  const base = createDefaultScene('threejs');
  const dropped = dropGeo3dShape(base, 'circle', { a: 3 });
  const updated = updateGeo3dShape(dropped.scene, dropped.entityId, {
    ...dropped.spec,
    parameters: { a: 5 },
  });
  assert.equal(updated.entities[dropped.entityId].components.geo3d?.parameters.a, 5);
  const tQuarter = Math.PI / 2;
  const frame = applyGeo3dAnimation(updated, tQuarter);
  const pos = frame.entities[dropped.entityId].components.transform?.position;
  assert.ok(Math.abs(pos![0]) < 0.01, 't=π/2 时 x≈0');
  assert.ok(Math.abs(pos![1] - 5) < 0.01, 't=π/2 时 y≈5');
  assert.ok(Math.abs(pos![2]) < 0.01);
});

test('成品 3D 动画脚本由 AST 转译且不包含 eval', () => {
  const base = createDefaultScene('threejs');
  const dropped = dropGeo3dShape(base, 'helix', { a: 1.5, h: 2 });
  const script = geo3dRuntimeScript(dropped.scene);
  assert.ok(script.includes(dropped.entityId));
  assert.ok(script.includes('Math.cos(t)'));
  assert.ok(script.includes('Math.sin(t)'));
  assert.ok(!script.includes('eval('));
  assert.doesNotThrow(() => new Function(script));
});
