export type EngineId = 'babylonjs' | 'threejs' | 'playcanvas';

export type PortType =
  | 'Mesh'
  | 'PhysicsBody'
  | 'PhysicsWorld'
  | 'Motion'
  | 'Force'
  | 'Step'
  | 'Number'
  | 'Expression'
  | 'Vector3'
  | 'Color'
  | 'Material'
  | 'Light'
  | 'DataTable';

export interface PortSpec {
  id: string;
  labelKey: string;
  type: PortType;
  required?: boolean;
  allowMultiple?: boolean;
  defaultExpression?: string;
}

export interface PortRef {
  nodeId: string;
  portId: string;
}

export interface NodeInstance {
  id: string;
  type: string;
  position: { x: number; y: number };
  groupId?: string;
  config: Record<string, string | number | boolean>;
}

export interface Edge {
  id: string;
  from: PortRef;
  to: PortRef;
}

export interface GraphGroup {
  id: string;
  labelKey: string;
  nodeIds: string[];
}

export interface GraphDocument {
  schemaVersion: 1;
  engine: EngineId;
  name: string;
  nodes: NodeInstance[];
  edges: Edge[];
  groups?: GraphGroup[];
  dataTables?: Record<string, number[]>;
}
