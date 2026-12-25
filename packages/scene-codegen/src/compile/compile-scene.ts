import { CodeBuilder } from '@web3d/codegen-core';
import { entityOrder, type CameraComponent, type Entity, type SceneDocument } from '@web3d/scene-model';
import { bootstrapForScene } from '../emit/boilerplate.ts';
import { emitBlueprint } from '../emit/blueprint.ts';
import { emitEntityBabylon } from '../emit/entity-babylon.ts';
import { emitEntityThree } from '../emit/entity-three.ts';
import { entityVar, sceneUsesPhysics, type CompileOptions, type EmitContext, type SceneCompileResult } from './context.ts';

export class SceneCompileError extends Error {
  constructor(public errors: string[]) {
    super(errors.join('\n'));
    this.name = 'SceneCompileError';
  }
}

export async function compileScene(
  scene: SceneDocument,
  options: CompileOptions = {},
): Promise<SceneCompileResult> {
  const usesPhysics = sceneUsesPhysics(scene);
  const builder = new CodeBuilder();
  const ctx: EmitContext = { scene, builder, usesPhysics };
  const bootstrap = bootstrapForScene(ctx);

  builder.addImport(bootstrap.imports.join('\n'));
  builder.defineConstant('DEG_TO_RAD', 'Math.PI / 180');
  if (usesPhysics) builder.defineConstant('FIXED_DT', `1 / ${scene.environment.fixedDtSteps}`);
  builder.addLine(bootstrap.header.join('\n'));

  const errors: string[] = [];
  const ordered = entityOrder(scene);
  for (const id of ordered) {
    const entity = scene.entities[id];
    const statements = scene.engine === 'threejs' ? emitEntityThree(ctx, entity) : emitEntityBabylon(ctx, entity);
    builder.addNodeBlock(entity.id, statements);
    const cameraStatements = emitCamera(ctx, entity);
    if (cameraStatements.length) builder.addNodeBlock(`${entity.id}_camera`, cameraStatements);
    if (entity.components.behavior?.blueprintId) {
      const blueprint = scene.blueprints[entity.components.behavior.blueprintId];
      if (!blueprint) errors.push(`${entity.name}: 找不到行为蓝图 ${entity.components.behavior.blueprintId}`);
      else errors.push(...emitBlueprint(ctx, entity, blueprint).errors);
    }
  }

  if (errors.length) throw new SceneCompileError(errors);
  builder.addLine(bootstrap.footer.join('\n'));
  const built = await builder.build({ stripNodeMarkers: options.stripNodeMarkers });
  return {
    ...built,
    engine: scene.engine,
    entityCount: ordered.length,
    blueprintCount: Object.keys(scene.blueprints).length,
  };
}

function emitCamera(ctx: EmitContext, entity: Entity): string[] {
  const cam = entity.components.camera;
  if (!cam || !cam.active) return [];
  const varName = entityVar(entity.id);
  const c = (key: string, value: number) => ctx.builder.constantFromConfig(entity.id, key, value);
  if (ctx.scene.engine === 'threejs') {
    const cfg = cam as CameraComponent;
    return [
      `camera = new THREE.PerspectiveCamera(${c('fov', cfg.fov)}, window.innerWidth / window.innerHeight, ${c('near', cfg.near)}, ${c('far', cfg.far)});`,
      `camera.position.set(${varName}.position.x, ${varName}.position.y, ${varName}.position.z);`,
      'controls.object = camera;',
      'controls.target.set(0, 0, 0);',
      `controls.autoRotate = ${cfg.autoRotate ? 'true' : 'false'};`,
      `controls.autoRotateSpeed = ${c('auto_rotate_speed', cfg.autoRotateSpeed)};`,
    ];
  }
  const cfg = cam as CameraComponent;
  return [
    `camera.fov = ${c('fov', cfg.fov)};`,
    `camera.radius = ${c('orbit_radius', cfg.orbitRadius)};`,
    `camera.minZ = ${c('near', cfg.near)};`,
    `camera.maxZ = ${c('far', cfg.far)};`,
    `camera.autoRotate = ${cfg.autoRotate ? 'true' : 'false'};`,
    `camera.autoRotateSpeed = ${c('auto_rotate_speed', cfg.autoRotateSpeed)};`,
  ];
}
