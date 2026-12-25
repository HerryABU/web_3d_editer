import type { EngineId, TemplateDescriptor } from '@web3d/graph-model';

const descriptors: Record<string, TemplateDescriptor> = {
  'lighting-directional': {
    id: 'lighting-directional',
    engine: 'all',
    category: 'lighting',
    labelKey: 'node.lighting.directional',
    license: 'MIT',
    version: '1.0.0',
    imports: [],
    ports: {
      inputs: [],
      outputs: [{ id: 'light', labelKey: 'port.light', type: 'Light' }],
    },
    configSchema: {
      intensity: { type: 'number', default: 1, minimum: 0 },
      color: { type: 'string', default: '#ffffff' },
    },
  },
  'lighting-material': {
    id: 'lighting-material',
    engine: 'all',
    category: 'lighting',
    labelKey: 'node.lighting.material',
    license: 'MIT',
    version: '1.0.0',
    imports: [],
    ports: {
      inputs: [{ id: 'mesh', labelKey: 'port.mesh', type: 'Mesh' }],
      outputs: [{ id: 'mesh', labelKey: 'port.mesh', type: 'Mesh' }],
    },
    configSchema: {
      color: { type: 'string', default: '#7aa2f7' },
      roughness: { type: 'number', default: 0.4, minimum: 0, maximum: 1 },
    },
  },
};

export function lightingDescriptors(engine: EngineId): TemplateDescriptor[] {
  return Object.values(descriptors).map((d) => ({ ...d, engine }));
}
