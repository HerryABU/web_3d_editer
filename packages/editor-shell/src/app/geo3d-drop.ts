import {
  addEntity, defaultComponent, setComponent, type Geo3dComponent, type MaterialComponent, type MeshComponent,
  type SceneDocument, type TransformComponent, type Vec3,
} from '@web3d/scene-model';
import {
  compileGeo3d, compileGeo3dRuntime, createGeo3dEvaluator, makeGeo3dSpec, sampleGeometry,
  type Geo3dSpec,
} from '@web3d/geo3d';

export interface Geo3dDropResult {
  scene: SceneDocument;
  entityId: string;
  spec: Geo3dSpec;
  triangleCount: number;
  nodeCount: number;
}

/** 把 GeoGebra 式图形「投放」到 3D 场景：精确 AST → 三角网格顶点 + 参数动画组件。 */
export function dropGeo3dShape(
  scene: SceneDocument,
  presetId: string,
  overrides: Record<string, number> = {},
): Geo3dDropResult {
  const spec = makeGeo3dSpec(presetId, overrides);
  const compiled = compileGeo3d(spec);
  const sampled = sampleGeometry(compiled);
  const created = addEntity(scene, { name: `${presetId}-${Object.keys(scene.entities).length + 1}`, components: ['mesh', 'material'] });
  let next = setComponent(created.scene, created.id, 'mesh', {
    ...defaultComponent('mesh'),
    shape: 'custom',
    vertices: JSON.stringify(sampled.vertices.map((v) => Math.round(v * 10000) / 10000)),
  } as MeshComponent);
  next = setComponent(next, created.id, 'material', {
    ...defaultComponent('material'),
    color: spec.color, roughness: 0.35, metalness: 0.15, wireframe: false,
  } as MaterialComponent);
  const start = createGeo3dEvaluator(spec).frame(0);
  next = setComponent(next, created.id, 'transform', {
    position: start.position, rotation: [0, 0, 0], scale: [1, 1, 1],
  });
  next = setComponent(next, created.id, 'geo3d', spec as Geo3dComponent);
  return { scene: next, entityId: created.id, spec, triangleCount: sampled.triangleCount, nodeCount: sampled.nodeCount };
}

/** 参数滑块或表达式改变后，重新编译 AST 与几何顶点。 */
export function updateGeo3dShape(scene: SceneDocument, entityId: string, spec: Geo3dSpec): SceneDocument {
  const entity = scene.entities[entityId];
  if (!entity || !entity.components.geo3d) return scene;
  const compiled = compileGeo3d(spec);
  const sampled = sampleGeometry(compiled);
  let next = setComponent(scene, entityId, 'mesh', {
    ...defaultComponent('mesh'),
    ...entity.components.mesh,
    shape: 'custom',
    vertices: JSON.stringify(sampled.vertices.map((v) => Math.round(v * 10000) / 10000)),
  } as MeshComponent);
  next = setComponent(next, entityId, 'material', {
    ...defaultComponent('material'),
    ...entity.components.material,
    color: spec.color,
  } as MaterialComponent);
  next = setComponent(next, entityId, 'geo3d', spec as Geo3dComponent);
  return next;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** 按播放时间推进所有 GeoGebra 图形（位置由精确 AST 与导数决定，返回不可变场景）。 */
export function applyGeo3dAnimation(scene: SceneDocument, elapsedSeconds: number): SceneDocument {
  let next = scene;
  for (const entity of Object.values(scene.entities)) {
    const geo = entity.components.geo3d;
    if (!geo) continue;
    const evaluator = createGeo3dEvaluator(geo as Geo3dSpec);
    const frame = evaluator.frame(elapsedSeconds);
    const transform: TransformComponent = entity.components.transform || defaultComponent('transform');
    const rotation: Vec3 = geo.animation.mode === 'move' && (frame.tangent[0] !== 0 || frame.tangent[2] !== 0)
      ? [0, round(Math.atan2(frame.tangent[0], frame.tangent[2]) * 180 / Math.PI), 0]
      : [0, round(elapsedSeconds * 30), 0];
    next = setComponent(next, entity.id, 'transform', {
      ...transform,
      position: frame.position.map(round) as Vec3,
      rotation,
    });
  }
  return next;
}

/** 导出成品 HTML 所需的 3D 参数动画脚本（不含 eval，表达式由 AST 转译）。 */
export function geo3dRuntimeScript(scene: SceneDocument): string {
  const entries = Object.values(scene.entities)
    .filter((entity) => Boolean(entity.components.geo3d))
    .map((entity) => ({ entityId: entity.id, spec: entity.components.geo3d as unknown as Geo3dSpec }));
  return compileGeo3dRuntime(entries);
}
