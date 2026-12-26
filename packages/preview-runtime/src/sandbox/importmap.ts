import type { EngineId } from '@web3d/graph-model';

export function importMapForEngine(engine: EngineId): Record<string, string> {
  if (engine === 'babylonjs') {
    return {
      '@babylonjs/core': './vendor/babylon.mjs',
      '@babylonjs/havok': './vendor/havok.mjs',
    };
  }
  if (engine === 'threejs') {
    return {
      'three': './vendor/three.mjs',
      'three/addons/controls/OrbitControls.js': './vendor/three.mjs',
      '@dimforge/rapier3d-compat': './vendor/rapier.mjs',
    };
  }
  return { 'playcanvas': './vendor/playcanvas.mjs' };
}
