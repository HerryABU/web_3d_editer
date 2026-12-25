import type { GraphDocument } from '@web3d/graph-model';
import type { Entity, SceneDocument, ViewportEngine } from '../types/index.ts';
import { defaultComponent } from '../graph/defaults.ts';

export const behaviorBlueprint: GraphDocument = {
  schemaVersion: 1,
  engine: 'threejs',
  name: 'orbit-physics',
  nodes: [
    { id: 'b_self', type: 'behavior-self', position: { x: 40, y: 120 }, config: {} },
    { id: 'b_orbit', type: 'motion-orbit', position: { x: 300, y: 40 }, config: { radius: 8, speed: 0.6, autoRotate: true } },
    { id: 'b_body', type: 'physics-rigid-body', position: { x: 300, y: 200 }, config: { mass: 1, friction: 0.5, restitution: 0.3, shape: 'auto' } },
    { id: 'b_force', type: 'physics-force', position: { x: 560, y: 200 }, config: { force: 'sin(t) * 2', axis: 'y' } },
    { id: 'b_step', type: 'physics-step', position: { x: 820, y: 200 }, config: { fixedDtSteps: 240 } },
  ],
  edges: [
    { id: 'be1', from: { nodeId: 'b_self', portId: 'mesh' }, to: { nodeId: 'b_orbit', portId: 'target' } },
    { id: 'be2', from: { nodeId: 'b_self', portId: 'mesh' }, to: { nodeId: 'b_body', portId: 'mesh' } },
    { id: 'be3', from: { nodeId: 'b_body', portId: 'body' }, to: { nodeId: 'b_force', portId: 'body' } },
    { id: 'be4', from: { nodeId: 'b_force', portId: 'body' }, to: { nodeId: 'b_step', portId: 'body' } },
  ],
};

export function createDefaultScene(engine: ViewportEngine = 'threejs'): SceneDocument {
  const sphere: Entity = {
    id: 'e_sphere', name: '球体', parentId: null, children: [], visible: true,
    components: {
      transform: { position: [0, 2, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      mesh: { ...defaultComponent('mesh'), shape: 'sphere', radius: 1, segments: 32 },
      material: { ...defaultComponent('material'), color: '#7aa2f7' },
      behavior: { blueprintId: 'bp_orbit_physics' },
    },
  };
  const cube: Entity = {
    id: 'e_cube', name: '立方体', parentId: null, children: [], visible: true,
    components: {
      transform: { position: [3, 1, 0], rotation: [0, 30, 0], scale: [1, 1, 1] },
      mesh: { ...defaultComponent('mesh'), shape: 'box', width: 1.5, height: 1.5, depth: 1.5 },
      material: { ...defaultComponent('material'), color: '#f78c6c', roughness: 0.3 },
      rigidbody: { ...defaultComponent('rigidbody'), type: 'dynamic', mass: 2, shape: 'box' },
    },
  };
  const ground: Entity = {
    id: 'e_ground', name: '地面', parentId: null, children: [], visible: true,
    components: {
      transform: { position: [0, -0.5, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      mesh: { ...defaultComponent('mesh'), shape: 'plane', width: 24, height: 24 },
      material: { ...defaultComponent('material'), color: '#2a3448', roughness: 0.9, metalness: 0 },
      rigidbody: { ...defaultComponent('rigidbody'), type: 'static', mass: 0, shape: 'box' },
    },
  };
  const light: Entity = {
    id: 'e_light', name: '主光源', parentId: null, children: [], visible: true,
    components: {
      transform: { position: [6, 10, 6], rotation: [-45, 30, 0], scale: [1, 1, 1] },
      light: { ...defaultComponent('light'), type: 'directional', color: '#ffffff', intensity: 1.4 },
    },
  };
  const camera: Entity = {
    id: 'e_camera', name: '主相机', parentId: null, children: [], visible: true,
    components: {
      transform: { position: [0, 4, 10], rotation: [-15, 0, 0], scale: [1, 1, 1] },
      camera: { ...defaultComponent('camera'), orbitRadius: 11, autoRotate: false, active: true },
    },
  };

  return {
    schemaVersion: 2,
    engine,
    name: 'demo-scene',
    rootIds: [camera.id, light.id, ground.id, sphere.id, cube.id],
    entities: Object.fromEntries([camera, light, ground, sphere, cube].map((e) => [e.id, e])),
    blueprints: { bp_orbit_physics: { ...behaviorBlueprint, engine } },
    dataTables: {},
    environment: { gravity: [0, -9.81, 0], fixedDtSteps: 240, background: '#0f111a', grid: true },
  };
}
