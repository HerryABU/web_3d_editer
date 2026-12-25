import * as BABYLON from '@babylonjs/core';

export function createGrid(scene: BABYLON.Scene, size = 20, step = 1): BABYLON.Mesh {
  const points: BABYLON.Vector3[] = [];
  for (let i = -size; i <= size; i += step) {
    points.push(new BABYLON.Vector3(i, 0, -size), new BABYLON.Vector3(i, 0, size));
    points.push(new BABYLON.Vector3(-size, 0, i), new BABYLON.Vector3(size, 0, i));
  }
  const lines = BABYLON.MeshBuilder.CreateLineSystem('editor-grid', { lines: chunk(points, 2) }, scene);
  lines.color = new BABYLON.Color3(0.29, 0.36, 0.47);
  lines.isPickable = false;
  return lines;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
