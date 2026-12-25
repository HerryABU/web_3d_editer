import type { EngineTemplateMap, NodeCodegen } from '../../registry/types.ts';
import { physicsDescriptor, physicsKinds } from './descriptor.ts';
import { fixedDtConstant, numericPortOrConfig, shapeTypeOf } from './shared.ts';

const codegen: NodeCodegen = (ctx): Record<string, string> => {
  const kind = ctx.node.type.replace('physics-', '');
  const statements: string[] = [];
  const out = ctx.outputVar('world');

  if (kind === 'world') {
    const gravity = ctx.constant('gravity', ctx.config('gravity'));
    fixedDtConstant(ctx);
    statements.push(`app.systems.rigidbody.gravity = new pc.Vec3(0, ${gravity}, 0);`);
    statements.push(`const ${out} = app.systems.rigidbody.dynamicsWorld;`);
    ctx.builder.addNodeBlock(ctx.node.id, statements);
    return { world: out };
  }

  if (kind === 'rigid-body') {
    const mesh = ctx.inputs.mesh;
    if (!mesh) throw new Error(`${ctx.node.id} requires a connected mesh`);
    const mass = numericPortOrConfig(ctx, 'mass', 'mass');
    const friction = ctx.constant('friction', ctx.config('friction'));
    const restitution = ctx.constant('restitution', ctx.config('restitution'));
    const radius = ctx.constant('collider_radius', 0.5);
    const shape = shapeTypeOf(ctx);
    const bodyVar = ctx.outputVar('body');
    statements.push(`${mesh}.addComponent('rigidbody', { type: 'dynamic', mass: ${mass}, friction: ${friction}, restitution: ${restitution} });`);
    statements.push(`${mesh}.addComponent('collision', { type: '${shape}', radius: ${radius} });`);
    statements.push(`const ${bodyVar} = ${mesh}.rigidbody;`);
    ctx.builder.addNodeBlock(ctx.node.id, statements);
    return { body: bodyVar };
  }

  if (kind === 'force') {
    const body = ctx.inputs.body;
    if (!body) throw new Error(`${ctx.node.id} requires a connected physics body`);
    const force = numericPortOrConfig(ctx, 'force', 'force');
    const axis = String(ctx.config('axis'));
    const vec = axis === 'x' ? `${force}, 0, 0` : axis === 'z' ? `0, 0, ${force}` : `0, ${force}, 0`;
    statements.push(`frameCallbacks.push((dt) => { ${body}.applyForce(${vec}); });`);
    ctx.builder.addNodeBlock(ctx.node.id, statements);
    return { body };
  }

  const fixedDt = fixedDtConstant(ctx);
  statements.push(`frameCallbacks.push((dt) => { app.systems.rigidbody.step(dt, 10, ${fixedDt}); });`);
  statements.push(`const ${out} = app.systems.rigidbody.dynamicsWorld;`);
  ctx.builder.addNodeBlock(ctx.node.id, statements);
  return { world: out };
};

export function playcanvasPhysicsTemplates(): EngineTemplateMap {
  return Object.fromEntries(
    physicsKinds.map((kind) => {
      const id = `physics-${kind}`;
      return [id, { descriptor: physicsDescriptor(id, 'playcanvas'), codegen }];
    }),
  );
}
