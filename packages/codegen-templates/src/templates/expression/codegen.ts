import { preprocessExpression } from '@web3d/codegen-core';
import type { NodeCodegen, TemplateWithCodegen } from '../../registry/types.ts';
import { expressionDescriptor } from './descriptor.ts';

const codegen: NodeCodegen = (ctx) => {
  const raw = ctx.inputs.value || String(ctx.config('expression'));
  const js = preprocessExpression(raw).js;
  const out = ctx.outputVar('value');
  const statements = [/^[+-]?(\d+\.?\d*|\.\d+)$/.test(js)
    ? `const ${out} = ${ctx.constant('expression', js)};`
    : `const ${out} = ${js};`];
  ctx.builder.addNodeBlock(ctx.node.id, statements);
  return { value: out };
};

export function expressionTemplates(): TemplateWithCodegen[] {
  return (['babylonjs', 'threejs', 'playcanvas'] as const).map((engine) => ({
    descriptor: expressionDescriptor(engine),
    codegen,
  }));
}
