import type { PortType } from './graph.ts';

export type ValidationCode =
  | 'CYCLE_DETECTED'
  | 'PORT_TYPE_MISMATCH'
  | 'UNKNOWN_NODE'
  | 'UNKNOWN_PORT'
  | 'DUPLICATE_EDGE'
  | 'ENGINE_INCOMPATIBLE'
  | 'SELF_LOOP'
  | 'MULTIPLE_INPUTS';

export interface ValidationIssue {
  code: ValidationCode;
  message: string;
  nodeIds?: string[];
  edgeId?: string;
  path?: string[];
  sourceType?: PortType;
  targetType?: PortType;
}

export interface ValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
  order: string[];
}
