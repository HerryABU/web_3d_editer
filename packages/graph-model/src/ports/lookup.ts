import type { PortSpec, TemplateDescriptor } from '../types/index.ts';

export function getPortSpec(
  template: TemplateDescriptor,
  direction: 'inputs' | 'outputs',
  portId: string,
): PortSpec | undefined {
  return template.ports[direction].find((p) => p.id === portId);
}
