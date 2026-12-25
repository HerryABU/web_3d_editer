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
  } else if (kind === 'circle') {
    const target = requireTarget(ctx);
    const radius = numericValue(ctx, 'radius', 'radius');
    const speed = numericValue(ctx, 'speed', 'speed');
    const baseX = ctx.outputVar('base-x');
    const baseZ = ctx.outputVar('base-z');
    const angle = ctx.outputVar('angle');
    statements.push(`const ${baseX} = ${target}.position.x;`);
    statements.push(`const ${baseZ} = ${target}.position.z;`);
    statements.push(`let ${angle} = 0;`);
    statements.push(`frameCallbacks.push((dt) => {`);
    statements.push(`  ${angle} += ${speed} * dt;`);
    statements.push(`  ${target}.position.x = ${baseX} + Math.cos(${angle}) * ${radius};`);
    statements.push(`  ${target}.position.z = ${baseZ} + Math.sin(${angle}) * ${radius};`);
    statements.push(`});`);
    statements.push(`const ${out} = ${target};`);
  } else if (kind === 'ellipse') {
    const target = requireTarget(ctx);
    const radiusX = numericValue(ctx, 'radiusX', 'radiusX');
    const radiusZ = numericValue(ctx, 'radiusZ', 'radiusZ');
    const speed = numericValue(ctx, 'speed', 'speed');
    const baseX = ctx.outputVar('base-x');
    const baseZ = ctx.outputVar('base-z');
    const angle = ctx.outputVar('angle');
    statements.push(`const ${baseX} = ${target}.position.x;`);
    statements.push(`const ${baseZ} = ${target}.position.z;`);
    statements.push(`let ${angle} = 0;`);
    statements.push(`frameCallbacks.push((dt) => {`);
    statements.push(`  ${angle} += ${speed} * dt;`);
    statements.push(`  ${target}.position.x = ${baseX} + Math.cos(${angle}) * ${radiusX};`);
    statements.push(`  ${target}.position.z = ${baseZ} + Math.sin(${angle}) * ${radiusZ};`);
    statements.push(`});`);
    statements.push(`const ${out} = ${target};`);
  } else if (kind === 'parabola') {
    const target = requireTarget(ctx);
    const distance = numericValue(ctx, 'distance', 'distance');
    const peak = numericValue(ctx, 'peak', 'peak');
    const duration = numericValue(ctx, 'duration', 'duration');
    const loop = ctx.config<boolean>('loop');
    const baseX = ctx.outputVar('base-x');
    const baseY = ctx.outputVar('base-y');
    const elapsed = ctx.outputVar('elapsed');
    const progress = ctx.outputVar('progress');
    statements.push(`const ${baseX} = ${target}.position.x;`);
    statements.push(`const ${baseY} = ${target}.position.y;`);
    statements.push(`let ${elapsed} = 0;`);
    statements.push(`frameCallbacks.push((dt) => {`);
    statements.push(`  ${elapsed} += dt;`);
    statements.push(`  if (${elapsed} > ${duration}) ${elapsed} = ${loop ? '0' : duration};`);
    statements.push(`  const ${progress} = ${elapsed} / ${duration};`);
    statements.push(`  ${target}.position.x = ${baseX} + ${progress} * ${distance};`);
    statements.push(`  ${target}.position.y = ${baseY} + 4 * ${peak} * ${progress} * (1 - ${progress});`);
    statements.push(`});`);
    statements.push(`const ${out} = ${target};`);
  } else if (kind === 'bounce') {
    const target = requireTarget(ctx);
    const gravity = numericValue(ctx, 'gravity', 'gravity');
    const restitution = numericValue(ctx, 'restitution', 'restitution');
    const drift = numericValue(ctx, 'drift', 'drift');
    const baseX = ctx.outputVar('base-x');
    const baseRotX = ctx.outputVar('base-rot-x');
    const heightVar = ctx.outputVar('height');
    const velocity = ctx.outputVar('velocity');
    const spin = ctx.outputVar('spin');
    const travel = ctx.outputVar('travel');
    statements.push(`const ${baseX} = ${target}.position.x;`);
    statements.push(`const ${baseRotX} = ${target}.rotation.x;`);
    statements.push(`let ${heightVar} = ${target}.position.y;`);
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
    statements.push(`  ${target}.position.set(${baseX} + ${travel}, ${heightVar}, ${target}.position.z);`);
    statements.push(`  ${target}.rotation.x = ${baseRotX} + ${spin};`);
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
