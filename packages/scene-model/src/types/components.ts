export type Vec3 = [number, number, number];
export type ViewportEngine = 'threejs' | 'babylonjs';
export type GeometryShape = 'sphere' | 'box' | 'cylinder' | 'plane' | 'custom';

export interface TransformComponent {
  position: Vec3;
  rotation: Vec3; // degrees
  scale: Vec3;
}

export interface MeshComponent {
  shape: GeometryShape;
  radius: number;
  width: number;
  height: number;
  depth: number;
  segments: number;
  vertices: string;
}

export interface MaterialComponent {
  color: string;
  roughness: number;
  metalness: number;
  wireframe: boolean;
}

export interface LightComponent {
  type: 'directional' | 'point';
  color: string;
  intensity: number;
}

export interface CameraComponent {
  fov: number;
  near: number;
  far: number;
  orbitRadius: number;
  autoRotate: boolean;
  autoRotateSpeed: number;
  active: boolean;
}

export interface RigidBodyComponent {
  type: 'dynamic' | 'static' | 'kinematic';
  mass: number;
  friction: number;
  restitution: number;
  shape: 'auto' | 'sphere' | 'box' | 'cylinder';
  forceExpression: string;
  forceAxis: 'x' | 'y' | 'z';
}

export interface BehaviorComponent {
  blueprintId: string;
}

/** GeoGebra 式参数图形组件：保存精确表达式与动画参数，由 geo3d 内核编译与采样。 */
export interface Geo3dComponent {
  presetId: string;
  expressions: { x: string; y: string; z: string };
  parameters: Record<string, number>;
  domain: { u: [number, number]; v?: [number, number]; samples: number };
  animation: { speed: number; loop: boolean; mode: 'move' | 'trace'; tMin: number; tMax: number };
  color: string;
}

export type ComponentMap = {
  transform: TransformComponent;
  mesh: MeshComponent;
  material: MaterialComponent;
  light: LightComponent;
  camera: CameraComponent;
  rigidbody: RigidBodyComponent;
  behavior: BehaviorComponent;
  geo3d: Geo3dComponent;
};

export type ComponentType = keyof ComponentMap;
