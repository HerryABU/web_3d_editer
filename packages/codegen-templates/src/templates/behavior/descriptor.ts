import type { EngineId, TemplateDescriptor } from '@web3d/graph-model';

export function behaviorDescriptor(engine: EngineId): TemplateDescriptor {
  return {
    id: 'behavior-self',
    engine,
    category: 'data',
    labelKey: 'node.behavior.self',
    license: 'MIT',
    version: '1.0.0',
    imports: [],
    ports: {
      inputs: [],
      outputs: [{ id: 'mesh', labelKey: 'port.mesh', type: 'Mesh' }],
    },
    configSchema: {},
  };
}
