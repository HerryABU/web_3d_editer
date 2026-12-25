import type { EngineTemplateMap, NodeCodegen } from '../../registry/types.ts';
import { geometryDescriptor, geometryShapes } from './descriptor.ts';

const codegen: NodeCodegen = (ctx) => {
  const meshVar = ctx.outputVar('mesh');
  const geometryVar = ctx.outputVar('geometry');
  const shape = ctx.node.type.replace('geometry-', '');
  const statements: string[] = [];

  if (shape === 'sphere') {
    const radius = ctx.constant('radius', ctx.config('radius'));
    const widthSeg = ctx.constant('width_segments', ctx.config('widthSegments'));
    const heightSeg = ctx.constant('height_segments', ctx.config('heightSegments'));
    statements.push(`const ${geometryVar} = new THREE.SphereGeometry(${radius}, ${widthSeg}, ${heightSeg});`);
  } else if (shape === 'box') {
    const width = ctx.constant('width', ctx.config('width'));
    const height = ctx.constant('height', ctx.config('height'));
    const depth = ctx.constant('depth', ctx.config('depth'));
    statements.push(`const ${geometryVar} = new THREE.BoxGeometry(${width}, ${height}, ${depth});`);
  } else if (shape === 'cylinder') {
    const radius = ctx.constant('radius', ctx.config('radius'));
    const height = ctx.constant('height', ctx.config('height'));
    const radial = ctx.constant('radial_segments', ctx.config('tessellation'));
    statements.push(`const ${geometryVar} = new THREE.CylinderGeometry(${radius}, ${radius}, ${height}, ${radial});`);
  } else if (shape === 'plane') {
    const width = ctx.constant('width', ctx.config('width'));
    const height = ctx.constant('height', ctx.config('height'));
    const seg = ctx.constant('subdivisions', ctx.config('subdivisions'));
    statements.push(`const ${geometryVar} = new THREE.PlaneGeometry(${width}, ${height}, ${seg}, ${seg});`);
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
    statements.push(`const ${geometryVar} = new THREE.BufferGeometry();`);
    statements.push(`${geometryVar}.setAttribute('position', new THREE.Float32BufferAttribute(${vertexConst}, 3));`);
    statements.push(`${geometryVar}.computeVertexNormals();`);
  }

  statements.push(`const ${meshVar} = new THREE.Mesh(${geometryVar}, new THREE.MeshStandardMaterial({ color: 0x7aa2f7 }));`);
  statements.push(`scene.add(${meshVar});`);
  ctx.builder.addNodeBlock(ctx.node.id, statements);
  return { mesh: meshVar };
};

export function threeGeometryTemplates(): EngineTemplateMap {
  return Object.fromEntries(
    geometryShapes.map((shape) => {
      const id = `geometry-${shape}`;
      return [id, { descriptor: geometryDescriptor(id, 'threejs'), codegen }];
    }),
  );
}
