import { getPortSpec, isPortCompatible } from '../ports/index.ts';
import type { GraphDocument, TemplateDescriptor, ValidationIssue, ValidationResult } from '../types/index.ts';
import { findCycle } from './cycle.ts';
import { topologicalSort } from './topology.ts';

export type TemplateLookup = Record<string, TemplateDescriptor>;

export function validateGraph(graph: GraphDocument, templates: TemplateLookup): ValidationResult {
  const issues: ValidationIssue[] = [];
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const seenEdges = new Set<string>();
  const inputCounts = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  const indegree = new Map<string, number>();

  for (const node of graph.nodes) {
    adjacency.set(node.id, []);
    indegree.set(node.id, 0);
    const template = templates[node.type];
    if (!template) {
      issues.push({ code: 'UNKNOWN_NODE', message: `Unknown node type "${node.type}" for node ${node.id}`, nodeIds: [node.id] });
      continue;
    }
    if (template.engine !== 'all' && template.engine !== graph.engine) {
      issues.push({
        code: 'ENGINE_INCOMPATIBLE',
        message: `Node "${node.type}" is not available for engine ${graph.engine}`,
        nodeIds: [node.id],
      });
    }
  }

  for (const edge of graph.edges) {
    collectEdge(edge, nodeMap, templates, seenEdges, inputCounts, adjacency, indegree, issues);
  }

  const order = topologicalSort(graph.nodes.map((n) => n.id), adjacency, indegree);
  if (order.length !== graph.nodes.length) {
    const cycle = findCycle(graph.nodes.map((n) => n.id), adjacency);
    issues.push({
      code: 'CYCLE_DETECTED',
      message: `Cyclic dependency detected: ${cycle.join(' -> ')}`,
      path: cycle,
      nodeIds: cycle.slice(0, -1),
    });
  }

  return { ok: issues.length === 0, issues, order: issues.length === 0 ? order : [] };
}

function collectEdge(
  edge: GraphDocument['edges'][number],
  nodeMap: Map<string, GraphDocument['nodes'][number]>,
  templates: TemplateLookup,
  seenEdges: Set<string>,
  inputCounts: Map<string, number>,
  adjacency: Map<string, string[]>,
  indegree: Map<string, number>,
  issues: ValidationIssue[],
): void {
  const fromNode = nodeMap.get(edge.from.nodeId);
  const toNode = nodeMap.get(edge.to.nodeId);
  if (!fromNode || !toNode) {
    issues.push({ code: 'UNKNOWN_NODE', message: `Edge ${edge.id} references a missing node`, edgeId: edge.id });
    return;
  }
  if (edge.from.nodeId === edge.to.nodeId) {
    issues.push({ code: 'SELF_LOOP', message: `Self loop on node ${edge.from.nodeId}`, edgeId: edge.id, nodeIds: [edge.from.nodeId] });
    return;
  }
  const key = `${edge.from.nodeId}.${edge.from.portId}->${edge.to.nodeId}.${edge.to.portId}`;
  if (seenEdges.has(key)) {
    issues.push({ code: 'DUPLICATE_EDGE', message: `Duplicate edge ${key}`, edgeId: edge.id });
    return;
  }
  seenEdges.add(key);

  const fromTemplate = templates[fromNode.type];
  const toTemplate = templates[toNode.type];
  if (!fromTemplate || !toTemplate) return;
  const outPort = getPortSpec(fromTemplate, 'outputs', edge.from.portId);
  const inPort = getPortSpec(toTemplate, 'inputs', edge.to.portId);
  if (!outPort) {
    issues.push({ code: 'UNKNOWN_PORT', message: `Output port "${edge.from.portId}" not found on ${fromNode.type}`, edgeId: edge.id, nodeIds: [fromNode.id] });
    return;
  }
  if (!inPort) {
    issues.push({ code: 'UNKNOWN_PORT', message: `Input port "${edge.to.portId}" not found on ${toNode.type}`, edgeId: edge.id, nodeIds: [toNode.id] });
    return;
  }
  if (!isPortCompatible(outPort.type, inPort.type)) {
    issues.push({
      code: 'PORT_TYPE_MISMATCH',
      message: `Incompatible connection: ${fromNode.type}.${outPort.id} (${outPort.type}) -> ${toNode.type}.${inPort.id} (${inPort.type})`,
      edgeId: edge.id,
      nodeIds: [fromNode.id, toNode.id],
      sourceType: outPort.type,
      targetType: inPort.type,
    });
    return;
  }
  if (!inPort.allowMultiple) {
    const countKey = `${edge.to.nodeId}.${edge.to.portId}`;
    const count = (inputCounts.get(countKey) || 0) + 1;
    inputCounts.set(countKey, count);
    if (count > 1) {
      issues.push({ code: 'MULTIPLE_INPUTS', message: `Input port ${countKey} accepts only one connection`, edgeId: edge.id, nodeIds: [toNode.id] });
      return;
    }
  }
  adjacency.get(edge.from.nodeId)!.push(edge.to.nodeId);
  indegree.set(edge.to.nodeId, (indegree.get(edge.to.nodeId) || 0) + 1);
}
