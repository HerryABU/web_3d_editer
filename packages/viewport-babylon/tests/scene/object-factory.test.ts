import test from 'node:test';
import assert from 'node:assert/strict';
import * as BABYLON from '@babylonjs/core';
import { createDefaultScene } from '@web3d/scene-model';
import { applyTransform, createMesh, createObject, readTransform } from '../../src/scene/object-factory.ts';

const engine = new BABYLON.NullEngine();

test('creates Babylon objects for all default scene entities and reads back transforms', () => {
  const scene = createDefaultScene('babylonjs');
  const bScene = new BABYLON.Scene(engine);
  for (const entity of Object.values(scene.entities)) {
    const record = createObject(entity, bScene);
    assert.equal(record.node.name, entity.name);
    assert.equal((record.node.metadata as { entityId: string }).entityId, entity.id);
    const transform = readTransform(record.node);
    assert.deepEqual(transform.position, entity.components.transform!.position);
  }
  const cube = createObject(scene.entities.e_cube, bScene);
  applyTransform(cube.node, { ...scene.entities.e_cube, components: { ...scene.entities.e_cube.components, transform: { position: [2, 3, 4], rotation: [45, 0, 0], scale: [1, 1, 1] } } });
  assert.deepEqual(readTransform(cube.node).position, [2, 3, 4]);
  assert.equal(readTransform(cube.node).rotation[0], 45);
  bScene.dispose();
});

test('Babylon mesh factory handles all shapes', () => {
  const bScene = new BABYLON.Scene(engine);
  const base = { shape: 'sphere' as const, radius: 1, width: 1, height: 1, depth: 1, segments: 16, vertices: '[-1,-1,0, 1,-1,0, 0,1,0]' };
  for (const shape of ['sphere', 'box', 'cylinder', 'plane', 'custom'] as const) {
    const mesh = createMesh({ id: 'test', name: 'test', parentId: null, children: [], visible: true, components: {} }, { ...base, shape }, bScene);
    assert.ok(mesh.getTotalVertices() >= 0);
  }
  bScene.dispose();
});
