import type { ConfigFieldSchema, EngineId, TemplateDescriptor } from '@web3d/graph-model';

const fields: Record<string, Record<string, ConfigFieldSchema>> = {
  orbit: {
    radius: { type: 'number', default: 8, minimum: 0.1 },
    speed: { type: 'expression', default: '0.6' },
    autoRotate: { type: 'boolean', default: true },
  },
  linear: {
    velocity: { type: 'expression', default: '1' },
    axis: { type: 'select', default: 'x', options: ['x', 'y', 'z'] },
  },
  sine: {
    displacement: { type: 'expression', default: 'sin(t) * 2' },
    frequency: { type: 'number', default: 1, minimum: 0 },
  },
  path: {
    points: { type: 'string', default: '[[0,0,0], [4,0,0], [4,2,0]]' },
    duration: { type: 'number', default: 4, minimum: 0.1 },
  },
  driven: {
    followRotation: { type: 'boolean', default: true },
  },
  circle: {
    radius: { type: 'number', default: 3, minimum: 0.1 },
    speed: { type: 'expression', default: '1' },
  },
  ellipse: {
    radiusX: { type: 'number', default: 4, minimum: 0.1 },
    radiusZ: { type: 'number', default: 2, minimum: 0.1 },
    speed: { type: 'expression', default: '0.8' },
  },
  parabola: {
    distance: { type: 'number', default: 6 },
    peak: { type: 'number', default: 3, minimum: 0 },
    duration: { type: 'number', default: 2, minimum: 0.1 },
    loop: { type: 'boolean', default: true },
  },
  bounce: {
    gravity: { type: 'number', default: 9.81, minimum: 0 },
    restitution: { type: 'number', default: 0.65, minimum: 0, maximum: 1 },
    drift: { type: 'expression', default: '1.2' },
  },
};

const labels: Record<string, string> = {
  orbit: 'node.motion.orbit',
  linear: 'node.motion.linear',
  sine: 'node.motion.sine',
  path: 'node.motion.path',
  driven: 'node.motion.driven',
  circle: 'node.motion.circle',
  ellipse: 'node.motion.ellipse',
  parabola: 'node.motion.parabola',
  bounce: 'node.motion.bounce',
};

const inputPorts: Record<string, { id: string; labelKey: string; type: 'Mesh' | 'Expression' | 'Number' | 'PhysicsBody' }[]> = {
  orbit: [
    { id: 'target', labelKey: 'port.target', type: 'Mesh' },
    { id: 'speed', labelKey: 'port.speed', type: 'Expression' },
    { id: 'radius', labelKey: 'port.radius', type: 'Number' },
  ],
  linear: [
    { id: 'target', labelKey: 'port.target', type: 'Mesh' },
    { id: 'velocity', labelKey: 'port.velocity', type: 'Expression' },
  ],
  sine: [
    { id: 'target', labelKey: 'port.target', type: 'Mesh' },
    { id: 'displacement', labelKey: 'port.displacement', type: 'Expression' },
  ],
  path: [{ id: 'target', labelKey: 'port.target', type: 'Mesh' }],
  driven: [
    { id: 'target', labelKey: 'port.target', type: 'Mesh' },
    { id: 'body', labelKey: 'port.body', type: 'PhysicsBody' },
  ],
  circle: [
    { id: 'target', labelKey: 'port.target', type: 'Mesh' },
    { id: 'speed', labelKey: 'port.speed', type: 'Expression' },
    { id: 'radius', labelKey: 'port.radius', type: 'Number' },
  ],
  ellipse: [
    { id: 'target', labelKey: 'port.target', type: 'Mesh' },
    { id: 'speed', labelKey: 'port.speed', type: 'Expression' },
  ],
  parabola: [{ id: 'target', labelKey: 'port.target', type: 'Mesh' }],
  bounce: [{ id: 'target', labelKey: 'port.target', type: 'Mesh' }],
};

export function motionDescriptor(id: string, engine: EngineId): TemplateDescriptor {
  const kind = id.replace('motion-', '');
  return {
    id,
    engine,
    category: 'motion',
    labelKey: labels[kind],
    license: 'MIT',
    version: '1.0.0',
    imports: [],
    ports: {
      inputs: inputPorts[kind],
      outputs: [{ id: 'motion', labelKey: 'port.motion', type: 'Motion' }],
    },
    configSchema: fields[kind],
  };
}

export const motionKinds = ['orbit', 'linear', 'sine', 'path', 'driven', 'circle', 'ellipse', 'parabola', 'bounce'] as const;
