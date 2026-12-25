import { CodeBuilder } from '@web3d/codegen-core';
import { validateGraph, type GraphDocument, type ValidationIssue } from '@web3d/graph-model';
import { getTemplateImplementations, getTemplateLookup } from '../registry/registry.ts';
import { buildBootstrap } from './bootstrap.ts';
import { createNodeContext, type VariableTable } from './context.ts';

export class GenerationError extends Error {
  constructor(public issues: ValidationIssue[]) {
    super(issues.map((i) => i.message).join('\n'));
    this.name = 'GenerationError';
  }
}

export interface GenerationResult {
  code: string;
  sourceMap: { generatedLine: number; nodeId: string }[];
  imports: string[];
  constants: Record<string, string>;
  lineCount: number;
  estimatedBundleBytes: number;
  engine: GraphDocument['engine'];
  templateVersions: Record<string, string>;
  licenses: string[];
}

export async function generateCode(
  graph: GraphDocument,
  options: { stripNodeMarkers?: boolean } = {},
): Promise<GenerationResult> {
  const descriptors = getTemplateLookup(graph.engine);
  const implementations = getTemplateImplementations(graph.engine);
  const validation = validateGraph(graph, descriptors);
  if (!validation.ok) throw new GenerationError(validation.issues);

  const usesPhysics = graph.nodes.some((n) => n.type.startsWith('physics-'));
  const hasOrbit = graph.nodes.some((n) => n.type === 'motion-orbit');
  const bootstrap = buildBootstrap({ engine: graph.engine, usesPhysics, hasOrbit });

  const builder = new CodeBuilder();
  builder.addImport(bootstrap.imports.join('\n'));
  if (usesPhysics) builder.defineConstant('FIXED_DT', '1 / 240');
  builder.addLine(bootstrap.header.join('\n'));

  const variables: VariableTable = new Map();
  for (const nodeId of validation.order) {
    const node = graph.nodes.find((n) => n.id === nodeId)!;
    const ctx = createNodeContext(builder, graph, node, descriptors, variables);
    variables.set(node.id, implementations[node.type].codegen(ctx));
  }

  builder.addLine(bootstrap.footer.join('\n'));
  const built = await builder.build({ stripNodeMarkers: options.stripNodeMarkers });

  const usedTypes = [...new Set(graph.nodes.map((n) => n.type))].sort();
  return {
    ...built,
    engine: graph.engine,
    templateVersions: Object.fromEntries(usedTypes.map((id) => [id, descriptors[id].version])),
    licenses: [...new Set(usedTypes.map((id) => descriptors[id].license))].sort(),
  };
}
