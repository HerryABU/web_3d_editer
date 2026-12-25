import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExportBundle } from '@web3d/codegen-templates';
import { sampleGraph } from '../../../codegen-templates/tests/fixtures/graphs.ts';
import { extractDataTable, generateCircuitPackageJson, generateCircuitSource, rcStepNetlist, solveNetlist } from '../../src/index.ts';

test('acceptance 8: circuit export shares no import with 3D/physics export', async () => {
  const circuitTs = generateCircuitSource({ name: 'circuit-export', netlist: rcStepNetlist });
  const threeBundle = await buildExportBundle(sampleGraph('threejs'), { dependencies: [] });
  const babylonBundle = await buildExportBundle(sampleGraph('babylonjs'), { dependencies: [] });

  const circuitImports = [...circuitTs.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]);
  assert.deepEqual(circuitImports, ['@spice-ts/core']);
  assert.equal(JSON.parse(generateCircuitPackageJson()).dependencies['@spice-ts/core'], '0.3.0');

  for (const bundle of [threeBundle, babylonBundle]) {
    const imports = [...bundle.mainTs.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]);
    for (const dep of circuitImports) assert.equal(imports.includes(dep), false);
  }
});

test('circuit voltage series can be transferred as a JSON data table', async () => {
  const result = await solveNetlist(rcStepNetlist);
  const table = extractDataTable(result, 'out');
  assert.ok(table);
  assert.equal(table!.name, 'circuit-voltage-out');
  assert.ok(table!.values.length > 10);
  assert.ok(table!.values.every((v) => typeof v === 'number'));
});
