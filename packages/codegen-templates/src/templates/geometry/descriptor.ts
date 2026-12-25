import type { ConfigFieldSchema, EngineId, TemplateDescriptor } from '@web3d/graph-model';

const num = (defaultValue: number, minimum?: number): ConfigFieldSchema => ({
  type: 'number',
  default: defaultValue,
  ...(minimum !== undefined ? { minimum } : {}),
});

const schemas: Record<string, Record<string, ConfigFieldSchema>> = {
  sphere: {
    radius: num(1, 0.01),
    segments: num(32, 3),
    widthSegments: num(32, 3),
    heightSegments: num(16, 2),
  },
  box: { width: num(1, 0.01), height: num(1, 0.01), depth: num(1, 0.01) },
  cylinder: { radius: num(0.5, 0.01), height: num(2, 0.01), tessellation: num(24, 3) },
  plane: { width: num(4, 0.01), height: num(4, 0.01), subdivisions: num(1, 1) },
  custom: { vertices: { type: 'string', default: '[-1,-1,0, 1,-1,0, 0,1,0]' } },
};

export function geometryDescriptor(id: string, engine: EngineId): TemplateDescriptor {
  const shape = id.replace('geometry-', '');
  const labelKeys: Record<string, string> = {
    sphere: 'node.geometry.sphere',
    box: 'node.geometry.box',
    cylinder: 'node.geometry.cylinder',
    plane: 'node.geometry.plane',
    custom: 'node.geometry.custom',
  };
  return {
    id,
    engine,
    category: 'geometry',
    labelKey: labelKeys[shape],
    license: 'MIT',
    version: '1.0.0',
    imports: [],
    ports: {
      inputs: [],
      outputs: [{ id: 'mesh', labelKey: 'port.mesh', type: 'Mesh' }],
    },
    configSchema: schemas[shape],
  };
}

export const geometryShapes = ['sphere', 'box', 'cylinder', 'plane', 'custom'] as const;
