import * as BABYLON from '@babylonjs/core';
import type { Entity, MaterialComponent, MeshComponent, TransformComponent } from '@web3d/scene-model';

export interface ObjectRecord {
  node: BABYLON.Node;
  componentSignature: string;
}

export const DEG_TO_RAD = Math.PI / 180;

export function createObject(entity: Entity, scene: BABYLON.Scene): ObjectRecord {
  let node: BABYLON.Node;
  if (entity.components.mesh) {
    const mesh = createMesh(entity, entity.components.mesh, scene);
    const material = createMaterial(entity.components.material, scene);
    mesh.material = material;
    node = mesh;
  } else if (entity.components.light) {
    const light = entity.components.light;
    const transform = entity.components.transform as TransformComponent;
    const position = new BABYLON.Vector3(...transform.position);
    node = light.type === 'point'
      ? new BABYLON.PointLight(entity.name, position, scene)
      : new BABYLON.DirectionalLight(entity.name, new BABYLON.Vector3(-0.5, -1, -0.5), scene);
    if (node instanceof BABYLON.Light) {
      node.intensity = light.intensity;
      node.diffuse = BABYLON.Color3.FromHexString(light.color);
    }
  } else {
    node = new BABYLON.TransformNode(entity.name, scene);
  }
  node.name = entity.name;
  node.metadata = { entityId: entity.id };
  applyTransform(node, entity);
  return {
    node,
    componentSignature: JSON.stringify({ mesh: entity.components.mesh, material: entity.components.material, light: entity.components.light, geo3d: entity.components.geo3d }),
  };
}

export function createMesh(entity: Entity, mesh: MeshComponent, scene: BABYLON.Scene): BABYLON.Mesh {
  const name = entity.id;
  switch (mesh.shape) {
    case 'sphere':
      return BABYLON.MeshBuilder.CreateSphere(name, { diameter: mesh.radius * 2, segments: mesh.segments }, scene);
    case 'box':
      return BABYLON.MeshBuilder.CreateBox(name, { width: mesh.width, height: mesh.height, depth: mesh.depth }, scene);
    case 'cylinder':
      return BABYLON.MeshBuilder.CreateCylinder(name, { diameter: mesh.radius * 2, height: mesh.height, tessellation: mesh.segments }, scene);
    case 'plane':
      return BABYLON.MeshBuilder.CreatePlane(name, { width: mesh.width, height: mesh.height }, scene);
    default: {
      let positions: number[] = [];
      try {
        const parsed = JSON.parse(mesh.vertices);
        if (Array.isArray(parsed) && parsed.every((v) => typeof v === 'number')) positions = parsed;
      } catch { /* fallback empty */ }
      const target = new BABYLON.Mesh(name, scene);
      const indices = positions.length >= 9
        ? Array.from({ length: positions.length / 3 - 2 }, (_, i) => [0, i + 1, i + 2]).flat()
        : [0, 1, 2];
      const vertexData = new BABYLON.VertexData();
      vertexData.positions = positions;
      vertexData.indices = indices;
      vertexData.applyToMesh(target);
      return target;
    }
  }
}

export function createMaterial(material: MaterialComponent | undefined, scene: BABYLON.Scene): BABYLON.StandardMaterial {
  const mat = material || { color: '#7aa2f7', roughness: 0.4, metalness: 0.1, wireframe: false };
  const result = new BABYLON.StandardMaterial(`${mat.color}-mat`, scene);
  result.diffuseColor = BABYLON.Color3.FromHexString(mat.color);
  result.specularPower = Math.max(1, (1 - mat.roughness) * 64);
  result.wireframe = mat.wireframe;
  if (mat.metalness > 0.5) result.specularColor = BABYLON.Color3.FromHexString(mat.color);
  return result;
}

export function applyTransform(node: BABYLON.Node, entity: Entity): void {
  const transform = entity.components.transform as TransformComponent;
  if (node instanceof BABYLON.TransformNode) {
    node.position = new BABYLON.Vector3(...transform.position);
    node.rotation = new BABYLON.Vector3(
      transform.rotation[0] * DEG_TO_RAD,
      transform.rotation[1] * DEG_TO_RAD,
      transform.rotation[2] * DEG_TO_RAD,
    );
    node.scaling = new BABYLON.Vector3(...transform.scale);
    if (node instanceof BABYLON.Mesh) node.setEnabled(entity.visible);
    else node.getChildMeshes().forEach((m) => m.setEnabled(entity.visible));
  } else if (node instanceof BABYLON.PointLight || node instanceof BABYLON.DirectionalLight) {
    node.position = new BABYLON.Vector3(...transform.position);
  }
}

export function readTransform(node: BABYLON.Node): TransformComponent {
  const round = (value: number) => Math.round(value * 1000) / 1000;
  const position = (node as BABYLON.TransformNode).position || new BABYLON.Vector3();
  const rotation = (node as BABYLON.TransformNode).rotation || new BABYLON.Vector3();
  const scale = (node as BABYLON.TransformNode).scaling || new BABYLON.Vector3(1, 1, 1);
  return {
    position: [round(position.x), round(position.y), round(position.z)],
    rotation: [round(rotation.x / DEG_TO_RAD), round(rotation.y / DEG_TO_RAD), round(rotation.z / DEG_TO_RAD)],
    scale: [round(scale.x), round(scale.y), round(scale.z)],
  };
}
