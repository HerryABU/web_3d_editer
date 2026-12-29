import type { GraphDocument } from '@web3d/graph-model';
import type { ComponentMap, ComponentType, Vec3, ViewportEngine } from './components.ts';

export interface Entity {
  id: string;
  name: string;
  parentId: string | null;
  children: string[];
  visible: boolean;
  components: Partial<ComponentMap>;
}

export interface SceneEnvironment {
  gravity: Vec3;
  fixedDtSteps: number;
  background: string;
  grid: boolean;
}

export interface SceneDocument {
  schemaVersion: 2;
  engine: ViewportEngine;
  name: string;
  rootIds: string[];
  entities: Record<string, Entity>;
  blueprints: Record<string, GraphDocument>;
  dataTables: Record<string, number[]>;
  environment: SceneEnvironment;
}

export interface ComponentDescriptor {
  type: ComponentType;
  labelKey: string;
  required?: boolean;
}

export const COMPONENT_CATALOG: ComponentDescriptor[] = [
  { type: 'transform', labelKey: 'component.transform', required: true },
  { type: 'mesh', labelKey: 'component.mesh' },
  { type: 'material', labelKey: 'component.material' },
  { type: 'light', labelKey: 'component.light' },
  { type: 'camera', labelKey: 'component.camera' },
  { type: 'rigidbody', labelKey: 'component.rigidbody' },
  { type: 'behavior', labelKey: 'component.behavior' },
  { type: 'geo3d', labelKey: 'component.geo3d' },
];

export type GizmoMode = 'translate' | 'rotate' | 'scale';
export type ViewportProjection = 'perspective' | 'top' | 'front' | 'right';
