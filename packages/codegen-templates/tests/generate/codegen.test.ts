import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCode, buildExportBundle, getTemplateLookup } from '../../src/index.ts';
import { geometryGraph, sampleGraph } from '../fixtures/graphs.ts';

test('acceptance 1 & 2: sample graph generates readable deterministic code', async () => {
  const graph = sampleGraph('babylonjs');
  const a = await generateCode(graph);
  const b = await generateCode(graph);
  assert.equal(a.code, b.code);
  assert.match(a.code, /MeshBuilder\.CreateSphere/);
  assert.match(a.code, /ArcRotateCamera/);
  assert.match(a.code, /PhysicsAggregate/);
  assert.match(a.code, /HavokPlugin/);
  assert.ok(a.sourceMap.length > 0);
});

test('acceptance 4: all four geometries generate code on all three engines', async () => {
  for (const engine of ['babylonjs', 'threejs', 'playcanvas'] as const) {
    for (const shape of ['sphere', 'box', 'cylinder', 'plane']) {
      const result = await generateCode(geometryGraph(engine, shape));
      assert.ok(result.code.length > 100, `${engine}/${shape} produced empty code`);
      assert.doesNotMatch(result.code, /\beval\b|new Function/);
    }
  }
});

test('acceptance 5: orbit motion differs per engine as specified', async () => {
  const babylon = await generateCode(sampleGraph('babylonjs'));
  const three = await generateCode(sampleGraph('threejs'));
  const playcanvas = await generateCode(sampleGraph('playcanvas'));
  assert.match(babylon.code, /ArcRotateCamera/);
  assert.match(three.code, /OrbitControls/);
  assert.match(three.code, /controls\.target\.copy/);
  assert.match(playcanvas.code, /app\.on\('update'/);
});

test('acceptance 6 & 10: physics uses named FIXED_DT and no eval', async () => {
  const babylon = await generateCode(sampleGraph('babylonjs'));
  const three = await generateCode(sampleGraph('threejs'));
  assert.match(babylon.code, /const FIXED_DT = 1 \/ 240;/);
  assert.match(three.code, /const FIXED_DT = 1 \/ 240;/);
  assert.match(three.code, /physicsWorld\.step\(\)/);
  assert.match(three.code, /pair\.mesh\.position\.set/);
  for (const result of [babylon, three]) {
    assert.doesNotMatch(result.code, /\beval\s*\(|new Function/);
    assert.doesNotMatch(result.code, /algebrite/i);
  }
});

test('acceptance 7: symbolic expression port emits Math.sin(t) * 2 with no symbol import', async () => {
  const graph = sampleGraph('threejs');
  const result = await generateCode(graph, { stripNodeMarkers: true });
  assert.match(result.code, /Math\.sin\(t\) \* 2/);
  assert.doesNotMatch(result.code, /algebrite|@cortex-js|nerdamer/i);
  const bundle = await buildExportBundle(graph, { dependencies: [] });
  assert.match(bundle.mainTs, /Math\.sin\(t\) \* 2/);
  assert.equal(bundle.dependencies['algebrite'], undefined);
});

test('acceptance 3: engine templates filter ensures compatibility', () => {
  const lookup = getTemplateLookup('threejs');
  assert.ok(lookup['geometry-sphere']);
  assert.equal(Object.keys(lookup).length, Object.values(lookup).filter((t) => t.engine === 'threejs' || t.engine === 'all').length);
});
