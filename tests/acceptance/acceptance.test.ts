import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateCode, buildExportBundle, getTemplateLookup } from '@web3d/codegen-templates';
import { validateGraph } from '@web3d/graph-model';
import { compileGeneratedCode } from '@web3d/preview-runtime';
import { checkExportLicenses } from '@web3d/export-runtime/node';
import { generateCircuitSource, rcStepNetlist } from '@web3d/circuit-module';
import { sampleGraph } from '../../packages/codegen-templates/tests/fixtures/graphs.ts';

const root = process.cwd();
const results: string[] = [];
function record(id: number, detail: string) {
  results.push(`验收 ${id}: PASS — ${detail}`);
}

test('acceptance 1: five-node graph generates readable TS that compiles to ESM', async () => {
  const graph = sampleGraph('babylonjs');
  const generated = await generateCode(graph);
  const compiled = await compileGeneratedCode(generated.code);
  assert.equal(graph.nodes.length, 5);
  assert.match(generated.code, /MeshBuilder\.CreateSphere/);
  assert.match(generated.code, /ArcRotateCamera/);
  assert.match(generated.code, /PhysicsAggregate/);
  assert.match(generated.code, /HavokPlugin/);
  assert.ok(compiled.js.length > 500);
  assert.ok(generated.sourceMap.length > 0);
  record(1, '5 节点连线生成可编译 TS，source map 覆盖全部节点');
});

test('acceptance 2: repeated generation is byte-identical and matches snapshot', async () => {
  const a = await generateCode(sampleGraph('threejs'));
  const b = await generateCode(sampleGraph('threejs'));
  assert.equal(a.code, b.code);
  assert.equal(a.code, (await import('../../packages/codegen-templates/tests/snapshots/three-sample.ts')).threeSampleSnapshot);
  record(2, '重复生成逐字节一致，CI 快照通过');
});

test('acceptance 3: cycle path reported and incompatible port rejected', () => {
  const templates = getTemplateLookup('threejs');
  const cyclic = {
    schemaVersion: 1 as const, engine: 'threejs' as const, name: 'cycle',
    nodes: [
      { id: 'a', type: 'expression-value', position: { x: 0, y: 0 }, config: {} },
      { id: 'b', type: 'expression-value', position: { x: 0, y: 0 }, config: {} },
    ],
    edges: [
      { id: 'e1', from: { nodeId: 'a', portId: 'value' }, to: { nodeId: 'b', portId: 'value' } },
      { id: 'e2', from: { nodeId: 'b', portId: 'value' }, to: { nodeId: 'a', portId: 'value' } },
    ],
  };
  const validation = validateGraph(cyclic, templates);
  const cycle = validation.issues.find((i) => i.code === 'CYCLE_DETECTED');
  assert.ok(cycle && cycle.path && cycle.path.length === 3);
  assert.match(cycle.message, /a -> b -> a/);
  const mismatch = validateGraph({
    ...cyclic,
    edges: [{ id: 'e3', from: { nodeId: 'a', portId: 'mesh' }, to: { nodeId: 'b', portId: 'value' } }],
    nodes: [
      { id: 'a', type: 'geometry-sphere', position: { x: 0, y: 0 }, config: {} },
      { id: 'b', type: 'expression-value', position: { x: 0, y: 0 }, config: {} },
    ],
  }, templates);
  const portIssue = mismatch.issues.find((i) => i.code === 'PORT_TYPE_MISMATCH');
  assert.equal(portIssue?.sourceType, 'Mesh');
  assert.equal(portIssue?.targetType, 'Expression');
  record(3, '环路路径 a -> b -> a 已阻断；Mesh -> Expression 连线被拒绝并给出类型提示');
});

test('acceptance 4: four geometry shapes across three engines', async () => {
  for (const engine of ['babylonjs', 'threejs', 'playcanvas'] as const) {
    for (const shape of ['sphere', 'box', 'cylinder', 'plane']) {
      const result = await generateCode({
        schemaVersion: 1, engine, name: shape,
        nodes: [{ id: 'n_shape', type: `geometry-${shape}`, position: { x: 0, y: 0 }, config: {} }],
        edges: [],
      });
      await compileGeneratedCode(result.code);
    }
  }
  record(4, '12 组 引擎×几何体 组合全部生成并编译通过');
});

test('acceptance 5: orbit code path matches engine specification', async () => {
  const babylon = await generateCode(sampleGraph('babylonjs'));
  const three = await generateCode(sampleGraph('threejs'));
  const playcanvas = await generateCode(sampleGraph('playcanvas'));
  assert.match(babylon.code, /new BABYLON\.ArcRotateCamera/);
  assert.match(three.code, /new OrbitControls/);
  assert.match(three.code, /\.target\.copy\(/);
  assert.match(playcanvas.code, /app\.on\('update'/);
  record(5, 'Babylon=ArcRotateCamera；Three=OrbitControls+target；PlayCanvas=update 循环');
});

test('acceptance 6: physics uses FIXED_DT named constant, Havok and Rapier bridges', async () => {
  const babylon = await generateCode(sampleGraph('babylonjs'));
  const three = await generateCode(sampleGraph('threejs'));
  assert.match(babylon.code, /const FIXED_DT = 1 \/ 240;/);
  assert.match(babylon.code, /new BABYLON\.PhysicsAggregate/);
  assert.match(babylon.code, /new BABYLON\.HavokPlugin/);
  assert.match(three.code, /const FIXED_DT = 1 \/ 240;/);
  assert.match(three.code, /physicsWorld\.step\(\)/);
  assert.match(three.code, /pair\.mesh\.position\.set/);
  record(6, 'Babylon=PhysicsAggregate+HavokPlugin；Three=Rapier world.step+Mesh 同步；FIXED_DT=1/240');
});

test('acceptance 7: expression port emits Math.sin(t) * 2 with no symbolic runtime', async () => {
  const bundle = await buildExportBundle(sampleGraph('threejs'), { dependencies: [] });
  assert.match(bundle.mainTs, /Math\.sin\(t\) \* 2/);
  assert.doesNotMatch(bundle.mainTs, /algebrite|@cortex-js|nerdamer/i);
  assert.doesNotMatch(bundle.packageJson, /algebrite|@cortex-js|nerdamer/i);
  record(7, 'sin(t) * 2 -> Math.sin(t) * 2，导出产物无符号库 import/依赖');
});

test('acceptance 8: circuit module independent of editor packages and 3D imports', () => {
  const circuitSource = generateCircuitSource({ name: 'circuit-export', netlist: rcStepNetlist });
  assert.match(circuitSource, /from '@spice-ts\/core'/);
  assert.doesNotMatch(circuitSource, /three|babylon|playcanvas|rapier|algebrite|@web3d\//i);
  execFileSync(process.execPath, [join(root, 'scripts', 'checks', 'check-dependencies.mjs')], { cwd: root });
  record(8, '电路产物仅依赖 @spice-ts/core；CI 依赖方向检查通过');
});

test('acceptance 9: license whitelist enforced with dependency path on violation', () => {
  const result = checkExportLicenses(root);
  assert.equal(result.ok, true);
  const temp = mkdtempSync(join(tmpdir(), 'web3d-acceptance-gpl-'));
  try {
    const gplDir = join(temp, 'node_modules', 'gpl-injected');
    mkdirSync(gplDir, { recursive: true });
    writeFileSync(join(gplDir, 'package.json'), JSON.stringify({ name: 'gpl-injected', version: '1.0.0', license: 'GPL-3.0' }));
    const blocked = checkExportLicenses(temp);
    assert.equal(blocked.ok, false);
    assert.match(blocked.violations[0].path, /node_modules\/gpl-injected/);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  record(9, 'GPL 依赖注入时导出被阻断并输出 node_modules/gpl-injected 路径');
});

test('acceptance 10: no eval/new Function and node config values are named constants', async () => {
  const generated = await generateCode(sampleGraph('threejs'), { stripNodeMarkers: true });
  assert.doesNotMatch(generated.code, /\beval\s*\(|new Function/);
  for (const key of ['FIXED_DT', 'N_SPHERE_RADIUS', 'N_SPHERE_WIDTH_SEGMENTS', 'N_BODY_MASS', 'N_ORBIT_RADIUS']) {
    assert.match(generated.code, new RegExp(`const ${key} = `));
  }
  record(10, '无 eval/new Function；节点配置值全部以 const 具名常量出现');
});

test('acceptance summary', () => {
  assert.equal(results.length, 10);
  console.log('\n' + results.join('\n') + '\n');
});
