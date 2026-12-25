import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addEntity, commitHistory, createDefaultScene, createHistory, entityOrder,
  redoHistory, removeEntity, reparentEntity, setComponent, undoHistory, updateComponentField,
} from '../../src/index.ts';

test('default scene contains hierarchy, components and behavior blueprint', () => {
  const scene = createDefaultScene('threejs');
  assert.equal(scene.schemaVersion, 2);
  assert.ok(scene.entities.e_sphere.components.mesh);
  assert.ok(scene.entities.e_cube.components.rigidbody);
  assert.ok(scene.blueprints.bp_orbit_physics);
  assert.equal(entityOrder(scene).length, 5);
});

test('add, reparent and remove entities keep tree consistent', () => {
  let scene = createDefaultScene('threejs');
  const added = addEntity(scene, { name: '子对象', parentId: 'e_sphere', components: ['mesh', 'material'] });
  scene = added.scene;
  assert.equal(scene.entities[added.id].parentId, 'e_sphere');
  assert.ok(scene.entities.e_sphere.children.includes(added.id));

  scene = reparentEntity(scene, added.id, 'e_cube');
  assert.ok(!scene.entities.e_sphere.children.includes(added.id));
  assert.ok(scene.entities.e_cube.children.includes(added.id));

  const before = reparentEntity(scene, 'e_cube', added.id);
  assert.equal(before, scene, 'reparenting a parent under its descendant must be rejected');

  scene = removeEntity(scene, 'e_cube');
  assert.equal(scene.entities[added.id], undefined);
});

test('component updates and history undo/redo', () => {
  const initial = createDefaultScene('babylonjs');
  let history = createHistory(initial);
  const moved = updateComponentField(initial, 'e_sphere', 'transform', 'position', [1, 3, 2]);
  history = commitHistory(history, moved, '移动球体');
  assert.deepEqual(history.present.entities.e_sphere.components.transform?.position, [1, 3, 2]);
  history = undoHistory(history);
  assert.deepEqual(history.present.entities.e_sphere.components.transform?.position, [0, 2, 0]);
  history = redoHistory(history);
  assert.deepEqual(history.present.entities.e_sphere.components.transform?.position, [1, 3, 2]);

  const withoutMesh = setComponent(history.present, 'e_cube', 'mesh', null);
  assert.equal(withoutMesh.entities.e_cube.components.mesh, undefined);
  assert.equal(setComponent(withoutMesh, 'e_cube', 'transform', null), withoutMesh);
});
