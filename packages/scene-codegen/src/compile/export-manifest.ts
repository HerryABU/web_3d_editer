import type { SceneDocument } from '@web3d/scene-model';
import { sceneUsesPhysics } from './context.ts';

export interface LicenseTable {
  dependencies: { name: string; version: string; license: string; path: string }[];
}

export interface SceneExportManifest {
  packageJson: string;
  licensesJson: string;
  dependencies: Record<string, string>;
}

const versions: Record<string, string> = {
  '@babylonjs/core': '9.40.0',
  '@babylonjs/havok': '1.3.14',
  'three': '0.188.0',
  '@dimforge/rapier3d-compat': '0.21.0',
  'playcanvas': '2.25.0',
};

export function createSceneExportManifest(scene: SceneDocument, licenseTable: LicenseTable): SceneExportManifest {
  const usesPhysics = sceneUsesPhysics(scene);
  const names = scene.engine === 'threejs'
    ? ['three', ...(usesPhysics ? ['@dimforge/rapier3d-compat'] : [])]
    : ['@babylonjs/core', ...(usesPhysics ? ['@babylonjs/havok'] : [])];
  const dependencies = Object.fromEntries(names.sort().map((name) => [name, versions[name]]));
  const packageJson = JSON.stringify({
    name: `web3d-export-${scene.name.toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'scene'}`,
    version: '1.0.0',
    private: true,
    type: 'module',
    scripts: { dev: 'vite' },
    dependencies,
  }, null, 2) + '\n';
  const licensesJson = JSON.stringify({
    schemaVersion: 1,
    engine: scene.engine,
    dependencies: Object.fromEntries(names.map((name) => [name, licenseTable.dependencies.find((d) => d.name === name)?.license || 'UNKNOWN'])),
  }, null, 2) + '\n';
  return { packageJson, licensesJson, dependencies };
}
