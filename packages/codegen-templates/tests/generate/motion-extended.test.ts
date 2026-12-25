import test from 'node:test';
import assert from 'node:assert/strict';
import type { EngineId, GraphDocument } from '@web3d/graph-model';
import { generateCode, getTemplateLookup, getTemplateImplementations } from '../../src/index.ts';

function motionGraph(engine: EngineId, kind: string, config: Record<string, string | number | boolean> = {}): GraphDocument {
  return {
    schemaVersion: 1,
    engine,
    name: `motion-${kind}`,
    nodes: [
      { id: 'n_mesh', type: 'geometry-sphere', position: { x: 20, y: 40 }, config: { radius: 1, segments: 16, widthSegments: 16, heightSegments: 8 } },
      { id: 'n_m', type: `motion-${kind}`, position: { x: 300, y: 40 }, config },
    ],
    edges: [{ id: 'e1', from: { nodeId: 'n_mesh', portId: 'mesh' }, to: { nodeId: 'n_m', portId: 'target' } }],
  };
}

test('extended motion commands are registered for every engine with readable config fields', () => {
  for (const engine of ['threejs', 'babylonjs', 'playcanvas'] as const) {
    const lookup = getTemplateLookup(engine);
    const impl = getTemplateImplementations(engine);
    for (const kind of ['circle', 'ellipse', 'parabola', 'bounce']) {
      const id = `motion-${kind}`;
      assert.ok(lookup[id], `${engine} missing descriptor ${id}`);
      assert.ok(impl[id], `${engine} missing codegen ${id}`);
      assert.match(lookup[id].labelKey, /^node\.motion\./);
      assert.ok(Object.keys(lookup[id].configSchema).length >= 2);
    }
  }
});

test('circle motion emits parametric sin/cos orbit around the captured base position', async () => {
  for (const engine of ['threejs', 'babylonjs'] as const) {
    const result = await generateCode(motionGraph(engine, 'circle', { radius: 3, speed: 1 }));
    assert.match(result.code, /frameCallbacks\.push\(\(dt\) => \{/);
    assert.match(result.code, /const [a-z_]+_base_x = [^;]+\.position\.x;/);
    assert.match(result.code, /Math\.cos\([a-z_]+\) \* N_M_RADIUS;/);
    assert.match(result.code, /Math\.sin\([a-z_]+\) \* N_M_RADIUS;/);
    assert.match(result.code, /position\.x = [^;]+_base_x \+ /);
    assert.match(result.code, /position\.z = [^;]+_base_z \+ /);
    assert.match(result.code, /N_M_RADIUS = 3/);
    assert.doesNotMatch(result.code, /\beval\s*\(|new Function/);
  }
  const canvas = await generateCode(motionGraph('playcanvas', 'circle', { radius: 3, speed: 1 }));
  assert.match(canvas.code, /getLocalPosition\(\)\.clone\(\)/);
  assert.match(canvas.code, /setLocalPosition\(/);
  assert.match(canvas.code, /Math\.cos/);
});

test('ellipse motion uses independent X/Z radii', async () => {
  for (const engine of ['threejs', 'babylonjs', 'playcanvas'] as const) {
    const result = await generateCode(motionGraph(engine, 'ellipse', { radiusX: 4, radiusZ: 2, speed: 0.8 }));
    assert.match(result.code, /Math\.cos/);
    assert.match(result.code, /Math\.sin/);
    assert.match(result.code, /4/);
    assert.match(result.code, /2/);
  }
});

test('parabola motion follows a quadratic arc and loops when requested', async () => {
  for (const engine of ['threejs', 'babylonjs', 'playcanvas'] as const) {
    const loop = await generateCode(motionGraph(engine, 'parabola', { distance: 6, peak: 3, duration: 2, loop: true }));
    assert.match(loop.code, /\+ 4 \* N_M_PEAK \* [a-z_]+ \* \(1 - [a-z_]+\)/);
    assert.match(loop.code, /if \([a-z_]+ > N_M_DURATION\) [a-z_]+ = 0;/);
    assert.match(loop.code, /N_M_DISTANCE = 6/);

    const once = await generateCode(motionGraph(engine, 'parabola', { distance: 6, peak: 3, duration: 2, loop: false }));
    assert.match(once.code, /if \([a-z_]+ > N_M_DURATION\) [a-z_]+ = N_M_DURATION;/);
    assert.doesNotMatch(once.code, /= 0;\s*\n\s*const [a-z_]+_progress/);
  }
});

test('bounce motion integrates gravity, flips rotation on each ground hit and slides sideways', async () => {
  for (const engine of ['threejs', 'babylonjs'] as const) {
    const result = await generateCode(motionGraph(engine, 'bounce', { gravity: 9.81, restitution: 0.65, drift: 1.2 }));
    assert.match(result.code, /-= [^;]*\* dt;/);
    assert.match(result.code, /if \([^)]* <= 0\) \{/);
    assert.match(result.code, /Math\.PI/);
    assert.match(result.code, /rotation\.x = /);
  }
  const canvas = await generateCode(motionGraph('playcanvas', 'bounce'));
  assert.match(canvas.code, /setLocalEulerAngles/);
  assert.match(canvas.code, /Math\.PI/);
});
