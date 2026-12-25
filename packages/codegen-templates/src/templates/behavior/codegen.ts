import type { NodeCodegen, TemplateWithCodegen } from '../../registry/types.ts';
import { behaviorDescriptor } from './descriptor.ts';

/** Resolves to the host entity mesh supplied by the scene compiler. */
const codegen: NodeCodegen = (ctx): Record<string, string> => {
  const host = ctx.inputs.host;
  if (!host) throw new Error(`behavior-self (${ctx.node.id}) requires a host entity mesh`);
  return { mesh: host };
};

export function behaviorTemplates(): TemplateWithCodegen[] {
  return (['babylonjs', 'threejs', 'playcanvas'] as const).map((engine) => ({
    descriptor: behaviorDescriptor(engine),
    codegen,
  }));
}
