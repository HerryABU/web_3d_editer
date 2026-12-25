import type { EngineTemplateMap, NodeCodegen } from '../../registry/types.ts';
import { physicsDescriptor, physicsKinds } from './descriptor.ts';
import { fixedDtConstant, numericPortOrConfig, shapeTypeOf } from './shared.ts';

function colliderStatement(shape: string, radius: string, mass: string): string {
  if (shape === 'sphere') return `RAPIER.ColliderDesc.ball(${radius}).setMass(${mass})`;
  if (shape === 'cylinder') return `RAPIER.ColliderDesc.cylinder(${radius}, ${radius}).setMass(${mass})`;
  return `RAPIER.ColliderDesc.cuboid(${radius}, ${radius}, ${radius}).setMass(${mass})`;
}

const codegen: NodeCodegen = (ctx): Record<string, string> => {
  const kind = ctx.node.type.replace('physics-', '');
  const statements: string[] = [];
  const out = ctx.outputVar('world');

  if (kind === 'world') {
    const gravity = ctx.constant('gravity', ctx.config('gravity'));
    fixedDtConstant(ctx);
    statements.push(`physicsWorld.gravity = { x: 0, y: ${gravity}, z: 0 };`);
    statements.push(`const ${out} = physicsWorld;`);
    ctx.builder.addNodeBlock(ctx.node.id, statements);
    return { world: out };
  }

  if (kind === 'rigid-body') {
    const mesh = ctx.inputs.mesh;
    if (!mesh) throw new Error(`${ctx.node.id} requires a connected mesh`);
    const mass = numericPortOrConfig(ctx, 'mass', 'mass');
    const shape = shapeTypeOf(ctx);
    const radius = ctx.constant('collider_radius', 0.5);
    const bodyVar = ctx.outputVar('body');
    statements.push(`const ${bodyVar} = physicsWorld.createRigidBody(RAPIER.RigidBodyDesc.dynamic());`);
    statements.push(`physicsWorld.createCollider(${colliderStatement(shape, radius, mass)}, ${bodyVar});`);
    statements.push(`physicsSyncPairs.push({ mesh: ${mesh}, body: ${bodyVar} });`);
    ctx.builder.addNodeBlock(ctx.node.id, statements);
    return { body: bodyVar };
  }

  if (kind === 'force') {
    const body = ctx.inputs.body;
    if (!body) throw new Error(`${ctx.node.id} requires a connected physics body`);
    const force = numericPortOrConfig(ctx, 'force', 'force');
    const axis = String(ctx.config('axis'));
    const vector = axis === 'x' ? `{ x: ${force}, y: 0, z: 0 }`
      : axis === 'z' ? `{ x: 0, y: 0, z: ${force} }`
      : `{ x: 0, y: ${force}, z: 0 }`;
    statements.push(`frameCallbacks.push(() => { ${body}.addForce(${vector}, true); });`);
    ctx.builder.addNodeBlock(ctx.node.id, statements);
    return { body };
  }

  const fixedDt = fixedDtConstant(ctx);
  const accumulator = ctx.outputVar('accumulator');
  statements.push(`let ${accumulator} = 0;`);
  statements.push(`frameCallbacks.push((dt) => {`);
  statements.push(`  ${accumulator} += dt;`);
  statements.push(`  while (${accumulator} >= ${fixedDt}) {`);
  statements.push(`    physicsWorld.step();`);
  statements.push(`    ${accumulator} -= ${fixedDt};`);
  statements.push(`  }`);
  statements.push(`  for (const pair of physicsSyncPairs) {`);
  statements.push(`    pair.mesh.position.set(pair.body.translation().x, pair.body.translation().y, pair.body.translation().z);`);
  statements.push(`    pair.mesh.quaternion.set(pair.body.rotation().x, pair.body.rotation().y, pair.body.rotation().z, pair.body.rotation().w);`);
  statements.push(`  }`);
  statements.push(`});`);
  statements.push(`const ${out} = physicsWorld;`);
  ctx.builder.addNodeBlock(ctx.node.id, statements);
  return { world: out };
};

export function threePhysicsTemplates(): EngineTemplateMap {
  return Object.fromEntries(
    physicsKinds.map((kind) => {
      const id = `physics-${kind}`;
      return [id, { descriptor: physicsDescriptor(id, 'threejs'), codegen }];
    }),
  );
}
