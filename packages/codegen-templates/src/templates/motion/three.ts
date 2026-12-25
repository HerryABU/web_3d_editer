import type { EngineTemplateMap, NodeCodegen } from '../../registry/types.ts';
import { motionDescriptor, motionKinds } from './descriptor.ts';
import { numericValue, parsePoints, requireTarget } from './shared.ts';

const codegen: NodeCodegen = (ctx) => {
  const kind = ctx.node.type.replace('motion-', '');
  const out = ctx.outputVar('motion');
  const statements: string[] = [];

  if (kind === 'orbit') {
    const radius = numericValue(ctx, 'radius', 'radius');
    const speed = numericValue(ctx, 'speed', 'speed');
    const controlsVar = ctx.outputVar('controls');
    statements.push(`camera.position.set(0, ${radius} * 0.4, ${radius});`);
    statements.push(`const ${controlsVar} = new OrbitControls(camera, renderer.domElement);`);
    if (ctx.inputs.target) statements.push(`${controlsVar}.target.copy(${ctx.inputs.target}.position);`);
    statements.push(`${controlsVar}.enableDamping = true;`);
    statements.push(`${controlsVar}.autoRotate = ${ctx.config<boolean>('autoRotate') ? 'true' : 'false'};`);
    statements.push(`${controlsVar}.autoRotateSpeed = ${speed};`);
    statements.push(`frameCallbacks.push(() => { ${controlsVar}.update(); });`);
    statements.push(`const ${out} = ${controlsVar};`);
  } else if (kind === 'linear') {
    const target = requireTarget(ctx);
    const velocity = numericValue(ctx, 'velocity', 'velocity');
    const axis = String(ctx.config('axis'));
    if (!['x', 'y', 'z'].includes(axis)) throw new Error(`Invalid axis "${axis}"`);
    statements.push(`frameCallbacks.push((dt) => { ${target}.position.${axis} += ${velocity} * dt; });`);
    statements.push(`const ${out} = ${target};`);
  } else if (kind === 'sine') {
    const target = requireTarget(ctx);
    const displacement = numericValue(ctx, 'displacement', 'displacement');
    const frequency = ctx.constant('frequency', ctx.config('frequency'));
    const timeVar = ctx.outputVar('time');
    statements.push(`let ${timeVar} = 0;`);
    statements.push(`frameCallbacks.push((dt) => { ${timeVar} += dt * ${frequency}; ${target}.position.y = ${displacement}; });`);
    statements.push(`const ${out} = ${target};`);
  } else if (kind === 'path') {
    const target = requireTarget(ctx);
    const points = parsePoints(String(ctx.config('points')));
    const pointConst = ctx.constant('points', `[${points.map((p) => `[${p.join(', ')}]`).join(', ')}]`);
    const duration = ctx.constant('duration', ctx.config('duration'));
    const timeVar = ctx.outputVar('path-time');
    statements.push(`let ${timeVar} = 0;`);
    statements.push(`frameCallbacks.push((dt) => {`);
    statements.push(`  ${timeVar} = (${timeVar} + dt) % ${duration};`);
    statements.push(`  const progress = ${timeVar} / ${duration} * (${pointConst}.length - 1);`);
    statements.push(`  const index = Math.min(Math.floor(progress), ${pointConst}.length - 2);`);
    statements.push(`  const alpha = progress - index;`);
    statements.push(`  const start = ${pointConst}[index]; const end = ${pointConst}[index + 1];`);
    statements.push(`  ${target}.position.set(start[0] + (end[0] - start[0]) * alpha, start[1] + (end[1] - start[1]) * alpha, start[2] + (end[2] - start[2]) * alpha);`);
    statements.push(`});`);
    statements.push(`const ${out} = ${target};`);
  } else {
    const target = requireTarget(ctx);
    const body = ctx.inputs.body;
    if (!body) throw new Error(`${ctx.node.id} requires a connected physics body`);
    statements.push(`frameCallbacks.push(() => { ${target}.position.set(${body}.translation().x, ${body}.translation().y, ${body}.translation().z); });`);
    statements.push(`const ${out} = ${target};`);
  }

  ctx.builder.addNodeBlock(ctx.node.id, statements);
  return { motion: out };
};

export function threeMotionTemplates(): EngineTemplateMap {
  return Object.fromEntries(
    motionKinds.map((kind) => {
      const id = `motion-${kind}`;
      return [id, { descriptor: motionDescriptor(id, 'threejs'), codegen }];
    }),
  );
}
