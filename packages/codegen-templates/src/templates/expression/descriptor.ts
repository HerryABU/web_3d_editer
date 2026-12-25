import type { EngineId, TemplateDescriptor } from '@web3d/graph-model';

export function expressionDescriptor(engine: EngineId): TemplateDescriptor {
  return {
    id: 'expression-value',
    engine,
    category: 'expression',
    labelKey: 'node.expression.value',
    license: 'MIT',
    version: '1.0.0',
    imports: [],
    ports: {
      inputs: [{ id: 'value', labelKey: 'port.value', type: 'Expression' }],
      outputs: [{ id: 'value', labelKey: 'port.value', type: 'Expression' }],
    },
    configSchema: {
      expression: { type: 'expression', default: 'sin(t) * 2' },
    },
  };
}
