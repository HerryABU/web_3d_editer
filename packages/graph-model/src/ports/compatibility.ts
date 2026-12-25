import type { PortType } from '../types/index.ts';

const numericBridge: Record<string, PortType> = {
  'Expression>Number': 'Expression',
  'Number>Expression': 'Expression',
};

export function isPortCompatible(source: PortType, target: PortType): boolean {
  if (source === target) return true;
  return numericBridge[`${source}>${target}`] !== undefined;
}

export function formatPortType(type: PortType): string {
  return type;
}
