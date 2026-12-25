import test from 'node:test';
import assert from 'node:assert/strict';
import { tryConnect, validateGraph, type GraphDocument, type TemplateLookup } from '../../src/index.ts';

const templates: TemplateLookup = {
  'geometry-sphere': {
    id: 'geometry-sphere', engine: 'all', category: 'geometry', labelKey: 'node.geometry.sphere', license: 'MIT',
    version: '1.0.0', imports: [],
    ports: { inputs: [{ id: 'radius', labelKey: 'port.radius', type: 'Number' }], outputs: [{ id: 'mesh', labelKey: 'port.mesh', type: 'Mesh' }] },
    configSchema: { radius: { type: 'number', default: 1 } },
  },
  'physics-rigid-body': {
    id: 'physics-rigid-body', engine: 'all', category: 'physics', labelKey: 'node.physics.rigidBody', license: 'MIT',
    version: '1.0.0', imports: [],
    ports: {
      inputs: [{ id: 'mesh', labelKey: 'port.mesh', type: 'Mesh' }, { id: 'mass', labelKey: 'port.mass', type: 'Expression' }],
      outputs: [{ id: 'body', labelKey: 'port.body', type: 'PhysicsBody' }],
    },
    configSchema: { mass: { type: 'number', default: 1 } },
  },
  'physics-force': {
    id: 'physics-force', engine: 'all', category: 'physics', labelKey: 'node.physics.force', license: 'MIT',
    version: '1.0.0', imports: [],
    ports: {
      inputs: [{ id: 'body', labelKey: 'port.body', type: 'PhysicsBody' }, { id: 'force', labelKey: 'port.force', type: 'Expression' }],
      outputs: [{ id: 'body', labelKey: 'port.body', type: 'PhysicsBody' }],
    },
    configSchema: { force: { type: 'expression', default: '0' } },
  },
  'physics-relay': {
    id: 'physics-relay', engine: 'all', category: 'physics', labelKey: 'node.physics.relay', license: 'MIT',
    version: '1.0.0', imports: [],
    ports: {
      inputs: [{ id: 'body', labelKey: 'port.body', type: 'PhysicsBody' }],
      outputs: [{ id: 'body', labelKey: 'port.body', type: 'PhysicsBody' }],
    },
    configSchema: {},
  },
  'physics-step': {
    id: 'physics-step', engine: 'all', category: 'physics', labelKey: 'node.physics.step', license: 'MIT',
    version: '1.0.0', imports: [],
    ports: {
      inputs: [{ id: 'body', labelKey: 'port.body', type: 'PhysicsBody', allowMultiple: true }],
      outputs: [{ id: 'world', labelKey: 'port.world', type: 'PhysicsWorld' }],
    },
    configSchema: { fixedDt: { type: 'number', default: 1 / 240 } },
  },
};

function graph(edges: GraphDocument['edges']): GraphDocument {
  return {
    schemaVersion: 1,
    engine: 'babylonjs',
    name: 'test',
    nodes: [
      { id: 'n-sphere', type: 'geometry-sphere', position: { x: 0, y: 0 }, config: { radius: 1 } },
      { id: 'n-body', type: 'physics-rigid-body', position: { x: 200, y: 0 }, config: { mass: 1 } },
      { id: 'n-force', type: 'physics-force', position: { x: 400, y: 0 }, config: {} },
      { id: 'n-step', type: 'physics-step', position: { x: 600, y: 0 }, config: {} },
    ],
    edges,
  };
}

test('valid chain produces deterministic topological order', () => {
  const doc = graph([
    { id: 'e1', from: { nodeId: 'n-sphere', portId: 'mesh' }, to: { nodeId: 'n-body', portId: 'mesh' } },
    { id: 'e2', from: { nodeId: 'n-body', portId: 'body' }, to: { nodeId: 'n-force', portId: 'body' } },
    { id: 'e3', from: { nodeId: 'n-force', portId: 'body' }, to: { nodeId: 'n-step', portId: 'body' } },
  ]);
  const result = validateGraph(doc, templates);
  assert.equal(result.ok, true);
  assert.deepEqual(result.order, ['n-sphere', 'n-body', 'n-force', 'n-step']);
});

test('cycle detection reports the loop path', () => {
  const doc: GraphDocument = {
    ...graph([]),
    nodes: [
      { id: 'n-relay-a', type: 'physics-relay', position: { x: 0, y: 0 }, config: {} },
      { id: 'n-relay-b', type: 'physics-relay', position: { x: 200, y: 0 }, config: {} },
      { id: 'n-relay-c', type: 'physics-relay', position: { x: 400, y: 0 }, config: {} },
    ],
    edges: [
      { id: 'e1', from: { nodeId: 'n-relay-a', portId: 'body' }, to: { nodeId: 'n-relay-b', portId: 'body' } },
      { id: 'e2', from: { nodeId: 'n-relay-b', portId: 'body' }, to: { nodeId: 'n-relay-c', portId: 'body' } },
      { id: 'e3', from: { nodeId: 'n-relay-c', portId: 'body' }, to: { nodeId: 'n-relay-a', portId: 'body' } },
    ],
  };
  const result = validateGraph(doc, templates);
  assert.equal(result.ok, false);
  const cycle = result.issues.find((i) => i.code === 'CYCLE_DETECTED');
  assert.ok(cycle);
  assert.ok(cycle.path && cycle.path.length >= 3);
  assert.equal(cycle.path![0], cycle.path![cycle.path!.length - 1]);
});

test('tryConnect rejects incompatible ports with type hint', () => {
  const doc = graph([]);
  const { issue } = tryConnect(
    doc,
    { nodeId: 'n-sphere', portId: 'mesh' },
    { nodeId: 'n-body', portId: 'mass' },
    templates,
  );
  assert.ok(issue);
  assert.equal(issue!.code, 'PORT_TYPE_MISMATCH');
  assert.equal(issue!.sourceType, 'Mesh');
  assert.equal(issue!.targetType, 'Expression');
  assert.match(issue!.message, /Mesh.*Expression/);
});

test('tryConnect rejects cycle-forming edge', () => {
  const doc: GraphDocument = {
    ...graph([]),
    nodes: [
      { id: 'n-relay-a', type: 'physics-relay', position: { x: 0, y: 0 }, config: {} },
      { id: 'n-relay-b', type: 'physics-relay', position: { x: 200, y: 0 }, config: {} },
    ],
    edges: [{ id: 'e1', from: { nodeId: 'n-relay-a', portId: 'body' }, to: { nodeId: 'n-relay-b', portId: 'body' } }],
  };
  const { graph: next, issue } = tryConnect(
    doc,
    { nodeId: 'n-relay-b', portId: 'body' },
    { nodeId: 'n-relay-a', portId: 'body' },
    templates,
  );
  assert.equal(next, doc);
  assert.equal(issue?.code, 'CYCLE_DETECTED');
});
