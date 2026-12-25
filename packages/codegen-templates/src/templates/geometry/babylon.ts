import type { EngineTemplateMap, NodeCodegen } from '../../registry/types.ts';
import { geometryDescriptor, geometryShapes } from './descriptor.ts';

const codegen: NodeCodegen = (ctx) => {
  const meshVar = ctx.outputVar('mesh');
  const name = ctx.builder.literal(ctx.node.id);
  const shape = ctx.node.type.replace('geometry-', '');
  const statements: string[] = [];

  if (shape === 'sphere') {
    const radius = ctx.constant('radius', ctx.config('radius'));
    const segments = ctx.constant('segments', ctx.config('segments'));
    statements.push(`const ${meshVar} = BABYLON.MeshBuilder.CreateSphere(${name}, { diameter: ${radius} * 2, segments: ${segments} }, scene);`);
  } else if (shape === 'box') {
    const width = ctx.constant('width', ctx.config('width'));
    const height = ctx.constant('height', ctx.config('height'));
    const depth = ctx.constant('depth', ctx.config('depth'));
    statements.push(`const ${meshVar} = BABYLON.MeshBuilder.CreateBox(${name}, { width: ${width}, height: ${height}, depth: ${depth} }, scene);`);
  } else if (shape === 'cylinder') {
    const diameter = ctx.constant('diameter', Number(ctx.config('radius')) * 2);
    const height = ctx.constant('height', ctx.config('height'));
    const tessellation = ctx.constant('tessellation', ctx.config('tessellation'));
    statements.push(`const ${meshVar} = BABYLON.MeshBuilder.CreateCylinder(${name}, { diameter: ${diameter}, height: ${height}, tessellation: ${tessellation} }, scene);`);
  } else if (shape === 'plane') {
    const width = ctx.constant('width', ctx.config('width'));
    const height = ctx.constant('height', ctx.config('height'));
    const subdivisions = ctx.constant('subdivisions', ctx.config('subdivisions'));
    statements.push(`const ${meshVar} = BABYLON.MeshBuilder.CreatePlane(${name}, { width: ${width}, height: ${height}, subdivisions: ${subdivisions} }, scene);`);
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
    const indices = positions.length >= 9
      ? Array.from({ length: positions.length / 3 - 2 }, (_, i) => `0, ${i + 1}, ${i + 2}`).join(', ')
      : '0, 1, 2';
    statements.push(`const ${meshVar} = new BABYLON.Mesh(${name}, scene);`);
    statements.push(`const ${ctx.outputVar('vertex-data')} = new BABYLON.VertexData();`);
    statements.push(`${ctx.outputVar('vertex-data')}.positions = ${vertexConst};`);
    statements.push(`${ctx.outputVar('vertex-data')}.indices = [${indices}];`);
    statements.push(`const ${ctx.outputVar('normals')} = [];`);
    statements.push(`BABYLON.VertexData.ComputeNormals(${vertexConst}, ${ctx.outputVar('vertex-data')}.indices, ${ctx.outputVar('normals')});`);
    statements.push(`${ctx.outputVar('vertex-data')}.normals = ${ctx.outputVar('normals')};`);
    statements.push(`${ctx.outputVar('vertex-data')}.applyToMesh(${meshVar});`);
  }

  ctx.builder.addNodeBlock(ctx.node.id, statements);
  return { mesh: meshVar };
};

export function babylonGeometryTemplates(): EngineTemplateMap {
  return Object.fromEntries(
    geometryShapes.map((shape) => {
      const id = `geometry-${shape}`;
      return [id, { descriptor: geometryDescriptor(id, 'babylonjs'), codegen }];
    }),
  );
}
