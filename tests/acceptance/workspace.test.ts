import test from 'node:test';
import assert from 'node:assert/strict';
import { compileScene, createSceneExportManifest } from '@web3d/scene-codegen';
import {
  addEntity, createDefaultScene, createHistory, setComponent, undoHistory,
} from '@web3d/scene-model';
import licenses from '../../licenses.json';

test('dual-backend scene editor: hierarchy, components and blueprints compile to runnable TS', async () => {
  for (const engine of ['threejs', 'babylonjs'] as const) {
    const scene = createDefaultScene(engine);
    const { scene: withChild, id } = addEntity(scene, { name: '子球体', parentId: 'e_sphere', components: ['mesh', 'material'] });
    const result = await compileScene(withChild);
    assert.equal(result.engine, engine);
    assert.equal(result.entityCount, 6);
    assert.ok(result.blueprintCount >= 1);
    assert.match(result.code, /const FIXED_DT = 1 \/ 240;/);
    assert.match(result.code, /const DEG_TO_RAD = Math\.PI \/ 180;/);
    assert.match(result.code, /Math\.sin\(t\) \* 2/);
    assert.doesNotMatch(result.code, /\beval\s*\(|new Function|algebrite/i);
    assert.ok(result.code.includes(`e_${id}`));

    const manifest = createSceneExportManifest(withChild, licenses);
    assert.doesNotMatch(manifest.packageJson, /algebrite|@cortex-js|nerdamer/i);
    assert.equal(Object.keys(manifest.dependencies).some((d) => d.includes('algebrite')), false);
    if (engine === 'threejs') assert.ok(manifest.dependencies.three);
    else assert.ok(manifest.dependencies['@babylonjs/core']);
  }
});

test('undo restores entity component edits', () => {
  const scene = createDefaultScene('threejs');
  const history = createHistory(scene);
  const edited = setComponent(scene, 'e_sphere', 'material', { color: '#ff0000', roughness: 0.2, metalness: 0, wireframe: false });
  const next = { ...history, past: [...history.past, scene], present: edited, future: [] };
  const undone = undoHistory(next);
  assert.equal(undone.present.entities.e_sphere.components.material?.color, '#7aa2f7');
});
