import type { Edge, EngineId, GraphDocument, PortRef, TemplateDescriptor, ValidationIssue } from '../types/index.ts';
import type { TemplateLookup } from './validate.ts';
import { validateGraph } from './validate.ts';

const blockingCodes = new Set([
  'PORT_TYPE_MISMATCH',
  'CYCLE_DETECTED',
  'SELF_LOOP',
  'DUPLICATE_EDGE',
  'MULTIPLE_INPUTS',
  'ENGINE_INCOMPATIBLE',
]);

export function tryConnect(
  graph: GraphDocument,
  from: PortRef,
  to: PortRef,
  templates: TemplateLookup,
): { graph: GraphDocument; issue?: ValidationIssue } {
  const candidate: Edge = { id: `e-${from.nodeId}-${from.portId}-${to.nodeId}-${to.portId}`, from, to };
  const next: GraphDocument = { ...graph, edges: [...graph.edges, candidate] };
  const result = validateGraph(next, templates);
  const blocking = result.issues.find((i) => blockingCodes.has(i.code));
  if (blocking) return { graph, issue: blocking };
  return { graph: next };
}

export function templatesForEngine(templates: TemplateLookup, engine: EngineId): TemplateDescriptor[] {
  return Object.values(templates)
    .filter((t) => t.engine === engine || t.engine === 'all')
    .sort((a, b) => a.category.localeCompare(b.category) || a.id.localeCompare(b.id));
}
