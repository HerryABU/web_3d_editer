import type { ConfigFieldSchema, EngineId, TemplateDescriptor } from '@web3d/graph-model';

const fields: Record<string, Record<string, ConfigFieldSchema>> = {
  world: {
    gravity: { type: 'number', default: -9.81 },
    fixedDtSteps: { type: 'number', default: 240, minimum: 1 },
  },
  'rigid-body': {
    mass: { type: 'expression', default: '1' },
    friction: { type: 'number', default: 0.5, minimum: 0 },
    restitution: { type: 'number', default: 0.3, minimum: 0 },
    shape: { type: 'select', default: 'auto', options: ['auto', 'sphere', 'box', 'cylinder'] },
  },
  force: {
    force: { type: 'expression', default: '0' },
    axis: { type: 'select', default: 'y', options: ['x', 'y', 'z'] },
  },
  step: {
    fixedDtSteps: { type: 'number', default: 240, minimum: 1 },
  },
};

const labels: Record<string, string> = {
  world: 'node.physics.world',
  'rigid-body': 'node.physics.rigidBody',
  force: 'node.physics.force',
  step: 'node.physics.step',
};

const ports: Record<string, TemplateDescriptor['ports']> = {
  world: {
    inputs: [],
    outputs: [{ id: 'world', labelKey: 'port.world', type: 'PhysicsWorld' }],
  },
  'rigid-body': {
    inputs: [
      { id: 'mesh', labelKey: 'port.mesh', type: 'Mesh' },
      { id: 'mass', labelKey: 'port.mass', type: 'Expression' },
    ],
    outputs: [{ id: 'body', labelKey: 'port.body', type: 'PhysicsBody' }],
  },
  force: {
    inputs: [
      { id: 'body', labelKey: 'port.body', type: 'PhysicsBody' },
      { id: 'force', labelKey: 'port.force', type: 'Expression' },
    ],
    outputs: [{ id: 'body', labelKey: 'port.body', type: 'PhysicsBody' }],
  },
  step: {
    inputs: [{ id: 'body', labelKey: 'port.body', type: 'PhysicsBody', allowMultiple: true }],
    outputs: [{ id: 'world', labelKey: 'port.world', type: 'PhysicsWorld' }],
  },
};

export function physicsDescriptor(id: string, engine: EngineId): TemplateDescriptor {
  const kind = id.replace('physics-', '');
  return {
    id,
    engine,
    category: 'physics',
    labelKey: labels[kind],
    license: 'MIT',
    version: '1.0.0',
    imports: [],
    ports: ports[kind],
    configSchema: fields[kind],
  };
}

export const physicsKinds = ['world', 'rigid-body', 'force', 'step'] as const;
