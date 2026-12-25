import type { EngineId, PortSpec } from './graph.ts';

export interface ConfigFieldSchema {
  type: 'number' | 'string' | 'boolean' | 'expression' | 'select';
  default: string | number | boolean;
  options?: string[];
  minimum?: number;
  maximum?: number;
  descriptionKey?: string;
}

export interface TemplateDescriptor {
  id: string;
  engine: EngineId | 'all';
  category: 'geometry' | 'motion' | 'physics' | 'expression' | 'lighting' | 'data';
  labelKey: string;
  license: string;
  ports: { inputs: PortSpec[]; outputs: PortSpec[] };
  configSchema: Record<string, ConfigFieldSchema>;
  imports: string[];
  version: string;
}
