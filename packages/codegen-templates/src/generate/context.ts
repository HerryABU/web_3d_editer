import { preprocessExpression, safeIdentifier, type CodeBuilder } from '@web3d/codegen-core';
import { getPortSpec, type GraphDocument, type NodeInstance, type TemplateLookup } from '@web3d/graph-model';
import type { CodegenContext } from '../registry/types.ts';

export type VariableTable = Map<string, Record<string, string>>;

export function createNodeContext(
  builder: CodeBuilder,
  graph: GraphDocument,
  node: NodeInstance,
  templates: TemplateLookup,
  variables: VariableTable,
): CodegenContext {
  const template = templates[node.type];
  const inputs: Record<string, string | undefined> = {};
  for (const port of template.ports.inputs) {
    const edge = graph.edges.find((e) => e.to.nodeId === node.id && e.to.portId === port.id);
    inputs[port.id] = edge ? variables.get(edge.from.nodeId)?.[edge.from.portId] : undefined;
  }
  return {
    builder,
    node,
    inputs,
    engine: graph.engine,
    outputVar: (portId) => `${safeIdentifier(node.id)}_${safeIdentifier(portId)}`,
    config: <T extends string | number | boolean>(key: string): T => {
      const configured = node.config[key];
      if (configured !== undefined) return configured as T;
      return template.configSchema[key]?.default as T;
    },
    constant: (key, value) => builder.constantFromConfig(node.id, key, value),
    expression: (raw) => preprocessExpression(raw).js,
    hasInput: (portId) => getPortSpec(template, 'inputs', portId) !== undefined && inputs[portId] !== undefined,
  };
}
