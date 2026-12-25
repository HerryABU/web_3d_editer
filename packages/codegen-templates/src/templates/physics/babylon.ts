import type { EngineTemplateMap, NodeCodegen } from '../../registry/types.ts';
import { physicsDescriptor, physicsKinds } from './descriptor.ts';
import { axisVector, fixedDtConstant, numericPortOrConfig, shapeTypeOf } from './shared.ts';

const codegen: NodeCodegen = (ctx): Record<string, string> => {
  const kind = ctx.node.type.replace('physics-', '');
  const statements: string[] = [];
  const out = ctx.outputVar('world');

  if (kind === 'world') {
    const gravity = ctx.constant('gravity', ctx.config('gravity'));
    fixedDtConstant(ctx);
    statements.push(`scene.enablePhysics(new BABYLON.Vector3(0, ${gravity}, 0), new BABYLON.HavokPlugin(true, havokInstance));`);
    statements.push(`const ${out} = scene.getPhysicsEngine()!;`);
    ctx.builder.addNodeBlock(ctx.node.id, statements);
    return { world: out };
  }

  if (kind === 'rigid-body') {
    const mesh = ctx.inputs.mesh;
    if (!mesh) throw new Error(`${ctx.node.id} requires a connected mesh`);
    const mass = numericPortOrConfig(ctx, 'mass', 'mass');
    const friction = ctx.constant('friction', ctx.config('friction'));
    const restitution = ctx.constant('restitution', ctx.config('restitution'));
    const shape = shapeTypeOf(ctx).toUpperCase();
    const bodyVar = ctx.outputVar('body');
    statements.push(`const ${bodyVar} = new BABYLON.PhysicsAggregate(${mesh}, BABYLON.PhysicsShapeType.${shape}, { mass: ${mass}, friction: ${friction}, restitution: ${restitution} }, scene);`);
    ctx.builder.addNodeBlock(ctx.node.id, statements);
    return { body: bodyVar };
  }

  if (kind === 'force') {
    const body = ctx.inputs.body;
    if (!body) throw new Error(`${ctx.node.id} requires a connected physics body`);
    const force = numericPortOrConfig(ctx, 'force', 'force');
    const vector = axisVector(String(ctx.config('axis')), force);
    statements.push(`frameCallbacks.push(() => { ${body}.body.applyForce(${vector}, ${body}.mesh.getAbsolutePosition()); });`);
    ctx.builder.addNodeBlock(ctx.node.id, statements);
    return { body };
  }

  const fixedDt = fixedDtConstant(ctx);
  statements.push(`const ${ctx.outputVar('physics-engine')} = scene.getPhysicsEngine()!;`);
  statements.push(`${ctx.outputVar('physics-engine')}.setSubTimeStep(${fixedDt} * 1000);`);
  statements.push(`let ${ctx.outputVar('accumulator')} = 0;`);
  statements.push(`frameCallbacks.push((dt) => {`);
  statements.push(`  ${ctx.outputVar('accumulator')} += dt;`);
  statements.push(`  while (${ctx.outputVar('accumulator')} >= ${fixedDt}) {`);
  statements.push(`    ${ctx.outputVar('physics-engine')}.setTimeStep(${fixedDt} * 1000);`);
  statements.push(`    ${ctx.outputVar('accumulator')} -= ${fixedDt};`);
  statements.push(`  }`);
  statements.push(`});`);
  statements.push(`const ${out} = ${ctx.outputVar('physics-engine')};`);
  ctx.builder.addNodeBlock(ctx.node.id, statements);
  return { world: out };
};

export function babylonPhysicsTemplates(): EngineTemplateMap {
  return Object.fromEntries(
    physicsKinds.map((kind) => {
      const id = `physics-${kind}`;
      return [id, { descriptor: physicsDescriptor(id, 'babylonjs'), codegen }];
    }),
  );
}
