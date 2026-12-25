import test from 'node:test';
import assert from 'node:assert/strict';
import { compileScene } from '@web3d/scene-codegen';
import { createDefaultScene } from '@web3d/scene-model';
import {
  MOTION_COMMAND_CATALOG, applyMotionCommand, buildMotionBlueprint, findMotionCommand, meshEntities,
  parseMotionCommand, runMotionCommand,
} from '../src/app/motion-commands.ts';

test('motion command catalog covers requested motions with Chinese command wording and defaults', () => {
  const kinds = MOTION_COMMAND_CATALOG.map((item) => item.kind);
  for (const kind of ['circle', 'ellipse', 'parabola', 'bounce']) assert.ok(kinds.includes(kind as never), kind);
  for (const item of MOTION_COMMAND_CATALOG) {
    assert.ok(item.label && item.summary && item.example && item.keywords.length > 0);
    assert.ok(Object.keys(item.config).length >= 2, `${item.kind} needs default config`);
  }
  assert.equal(findMotionCommand('circle')?.label, '圆周运动');
  assert.equal(findMotionCommand('nope'), undefined);
});

test('meshEntities only lists mesh objects and parseMotionCommand recognises motion and target name', () => {
  const scene = createDefaultScene('threejs');
  assert.ok(meshEntities(scene).every((entity) => entity.components.mesh));
  assert.ok(meshEntities(scene).some((entity) => entity.name === '球体'));

  const circle = parseMotionCommand('让球体做圆周运动', scene);
  assert.deepEqual(circle, { kind: 'circle', entityId: 'e_sphere', error: null });

  const bounce = parseMotionCommand('让立方体碰撞翻转', scene);
  assert.equal(bounce.kind, 'bounce');
  assert.equal(bounce.entityId, 'e_cube');

  const ellipse = parseMotionCommand('/椭圆轨道', scene);
  assert.equal(ellipse.kind, 'ellipse');
  assert.equal(ellipse.entityId, null, 'no named entity falls back to the current selection');

  const unknown = parseMotionCommand('帮我做个红烧肉', scene);
  assert.equal(unknown.kind, null);
  assert.match(unknown.error || '', /圆周运动/);
  assert.match(parseMotionCommand('   ', scene).error || '', /请输入动作命令/);
});

test('applyMotionCommand attaches a two-node behavior blueprint without mutating the source scene', () => {
  const scene = createDefaultScene('threejs');
  const result = applyMotionCommand(scene, 'e_sphere', 'circle');
  assert.ok(result.ok);
  if (!result.ok) return;
  assert.notEqual(result.scene, scene);
  assert.equal(scene.entities.e_sphere.components.behavior?.blueprintId, 'bp_orbit_physics', 'source scene stays untouched');
  assert.equal(result.entity.components.behavior?.blueprintId, result.blueprintId);
  assert.equal(result.scene.entities.e_sphere.components.behavior?.blueprintId, result.blueprintId);

  const blueprint = result.scene.blueprints[result.blueprintId];
  assert.deepEqual(blueprint.nodes.map((node) => node.type), ['behavior-self', 'motion-circle']);
  assert.deepEqual(blueprint.edges.map((edge) => [edge.from.portId, edge.to.portId]), [['mesh', 'target']]);
  assert.equal(blueprint.nodes[1].config.radius, 3);

  const built = buildMotionBlueprint(scene, 'ellipse', 'bp_x');
  assert.equal(built.nodes[1].type, 'motion-ellipse');
  assert.equal(built.engine, 'threejs');
});

test('applyMotionCommand rejects missing or non-mesh targets with actionable messages', () => {
  const scene = createDefaultScene('threejs');
  const missing = applyMotionCommand(scene, 'nope', 'circle');
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.match(missing.error, /请先选中/);
  const light = applyMotionCommand(scene, 'e_light', 'circle');
  assert.equal(light.ok, false);
  if (!light.ok) assert.match(light.error, /不是网格对象/);
});

test('command-built blueprints compile into real per-engine motion code', async () => {
  const threeScene = createDefaultScene('threejs');
  const circle = applyMotionCommand(threeScene, 'e_sphere', 'circle');
  assert.ok(circle.ok);
  if (!circle.ok) return;
  const compiled = await compileScene(circle.scene);
  assert.match(compiled.code, /Math\.cos\(/);
  assert.match(compiled.code, /Math\.sin\(/);
  assert.match(compiled.code, /frameCallbacks\.push/);
  assert.match(compiled.code, /B_MOTION_RADIUS = 3/);
  assert.match(compiled.code, /B_MOTION_SPEED = 1/);

  const bounce = applyMotionCommand(threeScene, 'e_cube', 'bounce');
  assert.ok(bounce.ok);
  if (!bounce.ok) return;
  const bounceCode = await compileScene(bounce.scene);
  assert.match(bounceCode.code, /Math\.PI/);
  assert.match(bounceCode.code, /rotation\.x =/);

  const babylonScene = createDefaultScene('babylonjs');
  const parabola = applyMotionCommand(babylonScene, 'e_cube', 'parabola');
  assert.ok(parabola.ok);
  if (!parabola.ok) return;
  const babylonCode = await compileScene(parabola.scene);
  assert.match(babylonCode.code, /B_MOTION_PEAK/);
  assert.match(babylonCode.code, /\* B_MOTION_DISTANCE/);
  assert.match(babylonCode.code, /1 - e_e_cube_motion_parabola_b_motion_progress/);
  assert.match(babylonCode.code, /frameCallbacks\.push/);
  assert.match(babylonCode.code, /e_e_cube\.position\.y =/);
});

test('runMotionCommand resolves named entities or falls back to the selected entity', () => {
  const scene = createDefaultScene('threejs');

  const named = runMotionCommand(scene, '让立方体碰撞翻转', 'e_sphere');
  assert.ok(named.ok);
  if (named.ok) {
    assert.equal(named.entity.id, 'e_cube', 'entity named in the command wins over selection');
    assert.equal(named.kind, 'bounce');
    assert.match(named.message, /立方体.*碰撞翻转.*motion-bounce/);
    assert.equal(named.scene.entities.e_cube.components.behavior?.blueprintId, named.blueprintId);
  }

  const fallback = runMotionCommand(scene, '椭圆轨道', 'e_cube');
  assert.ok(fallback.ok);
  if (fallback.ok) {
    assert.equal(fallback.entity.id, 'e_cube', 'unnamed command applies to the current selection');
    assert.equal(fallback.kind, 'ellipse');
    assert.equal(fallback.scene.entities.e_cube.components.behavior?.blueprintId, fallback.blueprintId);
  }

  const noTarget = runMotionCommand(scene, '抛物线运动', null);
  assert.equal(noTarget.ok, false);
  if (!noTarget.ok) assert.match(noTarget.error, /选中一个网格对象/);

  const unknown = runMotionCommand(scene, '红烧肉', 'e_sphere');
  assert.equal(unknown.ok, false);
  if (!unknown.ok) assert.match(unknown.error, /没有识别到动作/);

  const notMesh = runMotionCommand(scene, '转圈', 'e_light');
  assert.equal(notMesh.ok, false);
  if (!notMesh.ok) assert.match(notMesh.error, /不是网格对象/);

  assert.equal(scene.entities.e_cube.components.behavior, undefined, 'original scene is never mutated');
});
