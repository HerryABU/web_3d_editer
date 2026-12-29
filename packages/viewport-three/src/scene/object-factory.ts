import * as THREE from 'three';
import type { Entity, MaterialComponent, TransformComponent } from '@web3d/scene-model';
import { createGeometry, geometrySignature } from './geometry.ts';

export interface ObjectRecord {
  object: THREE.Object3D;
  geometrySignature: string;
  componentSignature: string;
}

export const DEG_TO_RAD = Math.PI / 180;

export function createObject(entity: Entity): ObjectRecord {
  let object: THREE.Object3D;
  let geoSignature = '';
  if (entity.components.mesh) {
    const mesh = new THREE.Mesh(
      createGeometry(entity.components.mesh),
      createMaterial(entity.components.material),
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    object = mesh;
    geoSignature = geometrySignature(entity.components.mesh);
  } else if (entity.components.light) {
    const light = entity.components.light;
    object = light.type === 'point'
      ? new THREE.PointLight(light.color, light.intensity)
      : new THREE.DirectionalLight(light.color, light.intensity);
  } else {
    object = new THREE.Group();
  }
  object.name = entity.name;
  object.userData.entityId = entity.id;
  applyTransform(object, entity);
  return {
    object,
    geometrySignature: geoSignature,
    componentSignature: JSON.stringify({ mesh: entity.components.mesh, material: entity.components.material, light: entity.components.light, geo3d: entity.components.geo3d }),
  };
}

export function applyTransform(object: THREE.Object3D, entity: Entity): void {
  const transform = entity.components.transform as TransformComponent;
  object.position.set(...transform.position);
  object.rotation.set(transform.rotation[0] * DEG_TO_RAD, transform.rotation[1] * DEG_TO_RAD, transform.rotation[2] * DEG_TO_RAD);
  object.scale.set(...transform.scale);
  object.visible = entity.visible;
}

export function createMaterial(material?: MaterialComponent): THREE.Material {
  const mat = material || { color: '#7aa2f7', roughness: 0.4, metalness: 0.1, wireframe: false };
  return new THREE.MeshStandardMaterial({
    color: mat.color,
    roughness: mat.roughness,
    metalness: mat.metalness,
    wireframe: mat.wireframe,
    side: THREE.DoubleSide,
  });
}

export function readTransform(object: THREE.Object3D): TransformComponent {
  return {
    position: [round(object.position.x), round(object.position.y), round(object.position.z)],
    rotation: [round(object.rotation.x / DEG_TO_RAD), round(object.rotation.y / DEG_TO_RAD), round(object.rotation.z / DEG_TO_RAD)],
    scale: [round(object.scale.x), round(object.scale.y), round(object.scale.z)],
  };
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
