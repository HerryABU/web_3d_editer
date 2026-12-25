import type { EngineId, GraphDocument } from '@web3d/graph-model';

export function sampleGraph(engine: EngineId): GraphDocument {
  return {
    schemaVersion: 1,
    engine,
    name: 'demo-scene',
    nodes: [
      { id: 'n_sphere', type: 'geometry-sphere', position: { x: 40, y: 120 }, config: { radius: 1, segments: 32, widthSegments: 32, heightSegments: 16 } },
      { id: 'n_orbit', type: 'motion-orbit', position: { x: 280, y: 40 }, config: { radius: 8, speed: 0.6, autoRotate: true } },
      { id: 'n_body', type: 'physics-rigid-body', position: { x: 280, y: 200 }, config: { mass: 1, friction: 0.5, restitution: 0.3, shape: 'auto' } },
      { id: 'n_force', type: 'physics-force', position: { x: 520, y: 200 }, config: { force: 'sin(t) * 2', axis: 'y' } },
      { id: 'n_step', type: 'physics-step', position: { x: 760, y: 200 }, config: { fixedDtSteps: 240 } },
    ],
    edges: [
      { id: 'e1', from: { nodeId: 'n_sphere', portId: 'mesh' }, to: { nodeId: 'n_orbit', portId: 'target' } },
      { id: 'e2', from: { nodeId: 'n_sphere', portId: 'mesh' }, to: { nodeId: 'n_body', portId: 'mesh' } },
      { id: 'e3', from: { nodeId: 'n_body', portId: 'body' }, to: { nodeId: 'n_force', portId: 'body' } },
      { id: 'e4', from: { nodeId: 'n_force', portId: 'body' }, to: { nodeId: 'n_step', portId: 'body' } },
    ],
  };
}

export function geometryGraph(engine: EngineId, shape: string): GraphDocument {
  return {
    schemaVersion: 1,
    engine,
    name: `geometry-${shape}`,
    nodes: [{ id: 'n_shape', type: `geometry-${shape}`, position: { x: 40, y: 40 }, config: {} }],
    edges: [],
  };
}
