import * as THREE from 'three';
import type { MeshComponent } from '@web3d/scene-model';

export function createGeometry(mesh: MeshComponent): THREE.BufferGeometry {
  switch (mesh.shape) {
    case 'sphere':
      return new THREE.SphereGeometry(mesh.radius, mesh.segments, Math.max(2, Math.round(mesh.segments / 2)));
    case 'box':
      return new THREE.BoxGeometry(mesh.width, mesh.height, mesh.depth);
    case 'cylinder':
      return new THREE.CylinderGeometry(mesh.radius, mesh.radius, mesh.height, mesh.segments);
    case 'plane':
      return new THREE.PlaneGeometry(mesh.width, mesh.height);
    default: {
      let positions: number[] = [];
      try {
        const parsed = JSON.parse(mesh.vertices);
        if (Array.isArray(parsed) && parsed.every((v) => typeof v === 'number')) positions = parsed;
      } catch { /* fallback empty geometry */ }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.computeVertexNormals();
      return geometry;
    }
  }
}

export function geometrySignature(mesh: MeshComponent): string {
  return JSON.stringify(mesh);
}
