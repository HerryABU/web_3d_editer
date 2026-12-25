import type { EngineTemplateMap, NodeCodegen } from '../../registry/types.ts';
import { geometryDescriptor, geometryShapes } from './descriptor.ts';

const codegen: NodeCodegen = (ctx) => {
  const entityVar = ctx.outputVar('mesh');
  const shape = ctx.node.type.replace('geometry-', '');
  const statements: string[] = [];
  statements.push(`const ${entityVar} = new pc.Entity(${ctx.builder.literal(ctx.node.id)});`);

  if (shape === 'sphere') {
    const radius = ctx.constant('radius', ctx.config('radius'));
    statements.push(`${entityVar}.addComponent('render', { type: 'sphere', castShadows: true });`);
    statements.push(`${entityVar}.setLocalScale(${radius} * 2, ${radius} * 2, ${radius} * 2);`);
  } else if (shape === 'box') {
    const width = ctx.constant('width', ctx.config('width'));
    const height = ctx.constant('height', ctx.config('height'));
    const depth = ctx.constant('depth', ctx.config('depth'));
    statements.push(`${entityVar}.addComponent('render', { type: 'box', castShadows: true });`);
    statements.push(`${entityVar}.setLocalScale(${width}, ${height}, ${depth});`);
  } else if (shape === 'cylinder') {
    const radius = ctx.constant('radius', ctx.config('radius'));
    const height = ctx.constant('height', ctx.config('height'));
    statements.push(`${entityVar}.addComponent('render', { type: 'cylinder', castShadows: true });`);
    statements.push(`${entityVar}.setLocalScale(${radius} * 2, ${height}, ${radius} * 2);`);
  } else if (shape === 'plane') {
    const width = ctx.constant('width', ctx.config('width'));
    const height = ctx.constant('height', ctx.config('height'));
    statements.push(`${entityVar}.addComponent('render', { type: 'plane', castShadows: true });`);
    statements.push(`${entityVar}.setLocalScale(${width}, 1, ${height});`);
  } else {
    const raw = String(ctx.config('vertices'));
    let positions: number[] = [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.every((v) => typeof v === 'number')) positions = parsed;
    } catch {
      positions = [];
    }
    const vertexConst = ctx.constant('vertices', `[${positions.join(', ')}]`);
    statements.push(`const ${ctx.outputVar('mesh-data')} = new pc.Mesh(app.graphicsDevice);`);
    statements.push(`${ctx.outputVar('mesh-data')}.setPositions(${vertexConst});`);
    statements.push(`${ctx.outputVar('mesh-data')}.update(pc.PRIMITIVE_TRIANGLES);`);
    statements.push(`${entityVar}.addComponent('render', { meshInstances: [new pc.MeshInstance(${ctx.outputVar('mesh-data')}, new pc.StandardMaterial())] });`);
  }
  statements.push(`app.root.addChild(${entityVar});`);
  ctx.builder.addNodeBlock(ctx.node.id, statements);
  return { mesh: entityVar };
};

export function playcanvasGeometryTemplates(): EngineTemplateMap {
  return Object.fromEntries(
    geometryShapes.map((shape) => {
      const id = `geometry-${shape}`;
      return [id, { descriptor: geometryDescriptor(id, 'playcanvas'), codegen }];
    }),
  );
}
