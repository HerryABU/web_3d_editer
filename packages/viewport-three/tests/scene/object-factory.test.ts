import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultScene } from '@web3d/scene-model';
import { applyTransform, createObject, readTransform } from '../../src/scene/object-factory.ts';
import { createGeometry } from '../../src/scene/geometry.ts';

test('creates Three.js objects for all component types and reads back transforms', () => {
  const scene = createDefaultScene('threejs');
  for (const entity of Object.values(scene.entities)) {
    const record = createObject(entity);
    assert.equal(record.object.userData.entityId, entity.id);
    assert.equal(record.object.name, entity.name);
    const transform = readTransform(record.object);
    assert.deepEqual(transform.position, entity.components.transform!.position);
    assert.deepEqual(transform.scale, entity.components.transform!.scale);
  }
  const cube = createObject(scene.entities.e_cube);
  applyTransform(cube.object, { ...scene.entities.e_cube, components: { ...scene.entities.e_cube.components, transform: { position: [1, 2, 3], rotation: [90, 0, 0], scale: [2, 2, 2] } } });
  const updated = readTransform(cube.object);
  assert.deepEqual(updated.position, [1, 2, 3]);
  assert.equal(updated.rotation[0], 90);
});

test('geometry factory handles all shapes', () => {
  const base = { shape: 'sphere' as const, radius: 1, width: 1, height: 1, depth: 1, segments: 16, vertices: '[-1,-1,0, 1,-1,0, 0,1,0]' };
  for (const shape of ['sphere', 'box', 'cylinder', 'plane', 'custom'] as const) {
    const geometry = createGeometry({ ...base, shape });
    assert.ok(geometry.attributes.position.count > 0);
  }
});
