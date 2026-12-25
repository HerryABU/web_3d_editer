import test from 'node:test';
import assert from 'node:assert/strict';
import { compileGeneratedCode } from '@web3d/preview-runtime';
import { addEntity, createDefaultScene, setComponent } from '@web3d/scene-model';
import { compileScene } from '../../src/index.ts';

test('compiles default scene for both engines deterministically to valid ESM', async () => {
  for (const engine of ['threejs', 'babylonjs'] as const) {
    const scene = createDefaultScene(engine);
    const first = await compileScene(scene);
    const second = await compileScene(scene);
    assert.equal(first.code, second.code);
    assert.equal(first.entityCount, 5);
    assert.equal(first.blueprintCount, 1);
    assert.match(first.code, /const FIXED_DT = 1 \/ 240;/);
    assert.match(first.code, /const DEG_TO_RAD = Math\.PI \/ 180;/);
    assert.match(first.code, /Math\.sin\(t\) \* 2/);
    assert.doesNotMatch(first.code, /\beval\s*\(|new Function|algebrite/i);
    const compiled = await compileGeneratedCode(first.code);
    assert.ok(compiled.js.length > 1000);
    if (engine === 'threejs') {
      assert.match(first.code, /new THREE\.Mesh/);
      assert.match(first.code, /new OrbitControls/);
      assert.match(first.code, /physicsWorld\.step\(\)/);
    } else {
      assert.match(first.code, /BABYLON\.MeshBuilder\.CreateSphere/);
      assert.match(first.code, /new BABYLON\.PhysicsAggregate/);
      assert.match(first.code, /new BABYLON\.HavokPlugin/);
    }
  }
});

test('child entities attach to parent in generated code', async () => {
  const scene = createDefaultScene('threejs');
  const { scene: next, id } = addEntity(scene, { name: '卫星', parentId: 'e_sphere', components: ['mesh', 'material'] });
  const result = await compileScene(next);
  assert.match(result.code, new RegExp(`e_${id}\\.position`));
  assert.match(result.code, new RegExp(`e_e_sphere\\.add\\(e_${id}\\)`));
});

test('blueprint errors are reported with entity context', async () => {
  const scene = createDefaultScene('threejs');
  const broken = setComponent(scene, 'e_sphere', 'behavior', { blueprintId: 'missing' });
  await assert.rejects(() => compileScene(broken), /找不到行为蓝图 missing/);
});
