import { safeIdentifier } from '@web3d/codegen-core';
import { createNodeContext, getTemplateImplementations, getTemplateLookup } from '@web3d/codegen-templates';
import { validateGraph, type GraphDocument } from '@web3d/graph-model';
import type { Entity } from '@web3d/scene-model';
import { entityVar, type EmitContext } from '../compile/context.ts';

export function emitBlueprint(
  ctx: EmitContext,
  entity: Entity,
  blueprint: GraphDocument,
): { errors: string[] } {
  const descriptors = getTemplateLookup(ctx.scene.engine);
  const implementations = getTemplateImplementations(ctx.scene.engine);
  const validation = validateGraph(blueprint, descriptors);
  if (!validation.ok) {
    return { errors: validation.issues.map((i) => `${entity.name}: ${i.message}`) };
  }

  const variables = new Map<string, Record<string, string>>();
  const prefix = `${entityVar(entity.id)}_${safeIdentifier(blueprint.name)}_`;

  for (const nodeId of validation.order) {
    const node = blueprint.nodes.find((n) => n.id === nodeId)!;
    const nodeCtx = createNodeContext(ctx.builder, blueprint, node, descriptors, variables);
    const scopedContext = {
      ...nodeCtx,
      outputVar: (portId: string) => `${prefix}${safeIdentifier(node.id)}_${safeIdentifier(portId)}`,
    };
    if (node.type === 'behavior-self') scopedContext.inputs.host = entityVar(entity.id);
    variables.set(node.id, implementations[node.type].codegen(scopedContext));
  }
  return { errors: [] };
}
