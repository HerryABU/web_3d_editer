import { readFileSync } from 'node:fs';
import type { GraphDocument } from '@web3d/graph-model';
import { generateCode } from './generator.ts';

const dependencyVersions: Record<string, string> = {
  '@babylonjs/core': '9.40.0',
  '@babylonjs/havok': '1.3.14',
  'three': '0.188.0',
  '@dimforge/rapier3d-compat': '0.21.0',
  'playcanvas': '2.25.0',
};

export function dependenciesForGraph(graph: GraphDocument): Record<string, string> {
  const usesPhysics = graph.nodes.some((n) => n.type.startsWith('physics-'));
  const names: string[] = [];
  if (graph.engine === 'babylonjs') {
    names.push('@babylonjs/core');
    if (usesPhysics) names.push('@babylonjs/havok');
  } else if (graph.engine === 'threejs') {
    names.push('three');
    if (usesPhysics) names.push('@dimforge/rapier3d-compat');
  } else {
    names.push('playcanvas');
  }
  return Object.fromEntries(names.sort().map((name) => [name, dependencyVersions[name]]));
}

export interface ExportBundle {
  mainTs: string;
  packageJson: string;
  licensesJson: string;
  dependencies: Record<string, string>;
  templateVersions: Record<string, string>;
}

export async function buildExportBundle(graph: GraphDocument, licenseTablePath?: string): Promise<ExportBundle> {
  const generated = await generateCode(graph, { stripNodeMarkers: true });
  const dependencies = dependenciesForGraph(graph);
  const packageJson = JSON.stringify({
    name: `web3d-export-${graph.name.toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'scene'}`,
    version: '1.0.0',
    private: true,
    type: 'module',
    scripts: { dev: 'vite' },
    dependencies,
  }, null, 2) + '\n';

  const selectedLicenses = licenseTablePath
    ? readSelectedLicenses(licenseTablePath, Object.keys(dependencies))
    : Object.fromEntries(Object.keys(dependencies).map((name) => [name, 'see licenses.json']));

  const licensesJson = JSON.stringify({
    schemaVersion: 1,
    engine: graph.engine,
    templateVersions: generated.templateVersions,
    dependencies: selectedLicenses,
  }, null, 2) + '\n';

  return {
    mainTs: generated.code,
    packageJson,
    licensesJson,
    dependencies,
    templateVersions: generated.templateVersions,
  };
}

function readSelectedLicenses(path: string, names: string[]): Record<string, string> {
  const table = JSON.parse(readFileSync(path, 'utf8')) as { dependencies: { name: string; license: string }[] };
  return Object.fromEntries(
    names.map((name) => [name, table.dependencies.find((d) => d.name === name)?.license || 'UNKNOWN']),
  );
}
