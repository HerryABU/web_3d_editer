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
    const target = ctx.inputs.target;
    const angleVar = ctx.outputVar('angle');
    const cameraVar = ctx.outputVar('orbit-camera');
    statements.push(`let ${angleVar} = 0;`);
    statements.push(`const ${cameraVar} = new pc.Entity(${ctx.builder.literal(ctx.node.id)});`);
    statements.push(`${cameraVar}.addComponent('camera', { clearColor: new pc.Color(0.06, 0.07, 0.1) });`);
    statements.push(`app.root.addChild(${cameraVar});`);
    statements.push(`app.on('update', (dt) => {`);
    statements.push(`  ${angleVar} += ${speed} * dt;`);
    statements.push(`  ${cameraVar}.setLocalPosition(Math.sin(${angleVar}) * ${radius}, ${radius} * 0.4, Math.cos(${angleVar}) * ${radius});`);
    statements.push(`  ${cameraVar}.lookAt(${target ? target + '.getPosition()' : 'pc.Vec3.ZERO'});`);
    statements.push(`});`);
    statements.push(`const ${out} = ${cameraVar};`);
  } else if (kind === 'linear') {
    const target = requireTarget(ctx);
    const velocity = numericValue(ctx, 'velocity', 'velocity');
    const axis = String(ctx.config('axis'));
    if (!['x', 'y', 'z'].includes(axis)) throw new Error(`Invalid axis "${axis}"`);
    statements.push(`frameCallbacks.push((dt) => {`);
    statements.push(`  const pos = ${target}.getLocalPosition().clone();`);
    statements.push(`  pos.${axis} += ${velocity} * dt;`);
    statements.push(`  ${target}.setLocalPosition(pos.x, pos.y, pos.z);`);
    statements.push(`});`);
    statements.push(`const ${out} = ${target};`);
  } else if (kind === 'sine') {
    const target = requireTarget(ctx);
    const displacement = numericValue(ctx, 'displacement', 'displacement');
    const frequency = ctx.constant('frequency', ctx.config('frequency'));
    const timeVar = ctx.outputVar('time');
    statements.push(`let ${timeVar} = 0;`);
    statements.push(`frameCallbacks.push((dt) => {`);
    statements.push(`  ${timeVar} += dt * ${frequency};`);
    statements.push(`  const pos = ${target}.getLocalPosition().clone();`);
    statements.push(`  pos.y = ${displacement};`);
    statements.push(`  ${target}.setLocalPosition(pos.x, pos.y, pos.z);`);
    statements.push(`});`);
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
    statements.push(`  ${target}.setLocalPosition(start[0] + (end[0] - start[0]) * alpha, start[1] + (end[1] - start[1]) * alpha, start[2] + (end[2] - start[2]) * alpha);`);
    statements.push(`});`);
    statements.push(`const ${out} = ${target};`);
  } else if (kind === 'circle' || kind === 'ellipse') {
    const target = requireTarget(ctx);
    const radiusX = kind === 'circle' ? numericValue(ctx, 'radius', 'radius') : numericValue(ctx, 'radiusX', 'radiusX');
    const radiusZ = kind === 'circle' ? radiusX : numericValue(ctx, 'radiusZ', 'radiusZ');
    const speed = numericValue(ctx, 'speed', 'speed');
    const base = ctx.outputVar('base');
    const angle = ctx.outputVar('angle');
    statements.push(`const ${base} = ${target}.getLocalPosition().clone();`);
    statements.push(`let ${angle} = 0;`);
    statements.push(`frameCallbacks.push((dt) => { ${angle} += ${speed} * dt; ${target}.setLocalPosition(${base}.x + Math.cos(${angle}) * ${radiusX}, ${base}.y, ${base}.z + Math.sin(${angle}) * ${radiusZ}); });`);
    statements.push(`const ${out} = ${target};`);
  } else if (kind === 'parabola') {
    const target = requireTarget(ctx);
    const distance = numericValue(ctx, 'distance', 'distance');
    const peak = numericValue(ctx, 'peak', 'peak');
    const duration = numericValue(ctx, 'duration', 'duration');
    const loop = ctx.config<boolean>('loop');
    const base = ctx.outputVar('base');
    const elapsed = ctx.outputVar('elapsed');
    const progress = ctx.outputVar('progress');
    statements.push(`const ${base} = ${target}.getLocalPosition().clone();`);
    statements.push(`let ${elapsed} = 0;`);
    statements.push(`frameCallbacks.push((dt) => {`);
    statements.push(`  ${elapsed} += dt;`);
    statements.push(`  if (${elapsed} > ${duration}) ${elapsed} = ${loop ? '0' : duration};`);
    statements.push(`  const ${progress} = ${elapsed} / ${duration};`);
    statements.push(`  ${target}.setLocalPosition(${base}.x + ${progress} * ${distance}, ${base}.y + 4 * ${peak} * ${progress} * (1 - ${progress}), ${base}.z);`);
    statements.push(`});`);
    statements.push(`const ${out} = ${target};`);
  } else if (kind === 'bounce') {
    const target = requireTarget(ctx);
    const gravity = numericValue(ctx, 'gravity', 'gravity');
    const restitution = numericValue(ctx, 'restitution', 'restitution');
    const drift = numericValue(ctx, 'drift', 'drift');
    const base = ctx.outputVar('base');
    const heightVar = ctx.outputVar('height');
    const velocity = ctx.outputVar('velocity');
    const spin = ctx.outputVar('spin');
    const travel = ctx.outputVar('travel');
    statements.push(`const ${base} = ${target}.getLocalPosition().clone();`);
    statements.push(`let ${heightVar} = ${base}.y;`);
    statements.push(`let ${velocity} = 0;`);
    statements.push(`let ${spin} = 0;`);
    statements.push(`let ${travel} = 0;`);
    statements.push(`frameCallbacks.push((dt) => {`);
    statements.push(`  ${velocity} -= ${gravity} * dt;`);
    statements.push(`  ${heightVar} += ${velocity} * dt;`);
    statements.push(`  if (${heightVar} <= 0) {`);
    statements.push(`    ${heightVar} = 0;`);
    statements.push(`    ${velocity} = -${velocity} * ${restitution};`);
    statements.push(`    ${spin} += Math.PI;`);
    statements.push(`  }`);
    statements.push(`  ${travel} += ${drift} * dt;`);
    statements.push(`  ${target}.setLocalPosition(${base}.x + ${travel}, ${heightVar}, ${base}.z);`);
    statements.push(`  const spinDegrees = ${spin} * 180 / Math.PI;`);
    statements.push(`  ${target}.setLocalEulerAngles(spinDegrees, 0, 0);`);
    statements.push(`});`);
    statements.push(`const ${out} = ${target};`);
  } else {
    const body = ctx.inputs.body;
    if (!body) throw new Error(`${ctx.node.id} requires a connected physics body`);
    statements.push(`frameCallbacks.push(() => { ${body}.syncEntity(); });`);
    statements.push(`const ${out} = ${body};`);
  }

  ctx.builder.addNodeBlock(ctx.node.id, statements);
  return { motion: out };
};

export function playcanvasMotionTemplates(): EngineTemplateMap {
  return Object.fromEntries(
    motionKinds.map((kind) => {
      const id = `motion-${kind}`;
      return [id, { descriptor: motionDescriptor(id, 'playcanvas'), codegen }];
    }),
  );
}
