import test from 'node:test';
import assert from 'node:assert/strict';
import { CodeBuilder } from '../../src/builder/index.ts';

test('builds deterministic formatted code with named constants and source map', async () => {
  const build = async () => {
    const builder = new CodeBuilder();
    builder.addImport("import { MeshBuilder } from '@babylonjs/core';");
    const radius = builder.constantFromConfig('sphere', 'radius', 2);
    builder.addNodeBlock('sphere', [`const mesh = MeshBuilder.CreateSphere('sphere', { diameter: ${radius} * 2 });`]);
    return builder.build();
  };
  const a = await build();
  const b = await build();
  assert.equal(a.code, b.code);
  assert.match(a.code, /const SPHERE_RADIUS = 2;/);
  assert.match(a.code, /@node:sphere/);
  assert.ok(a.sourceMap.length > 0);
  assert.equal(a.sourceMap[0].nodeId, 'sphere');
  const mappedLine = a.code.split('\n')[a.sourceMap[0].generatedLine - 1];
  assert.match(mappedLine, /const mesh =/);
});

test('stripNodeMarkers removes editor metadata from exported code', async () => {
  const builder = new CodeBuilder();
  builder.addNodeBlock('sphere', ['const mesh = createMesh();']);
  const exported = await builder.build({ stripNodeMarkers: true });
  assert.doesNotMatch(exported.code, /@node:/);
  assert.match(exported.code, /const mesh = createMesh\(\);/);
});
