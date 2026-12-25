import { preprocessExpression } from '@web3d/codegen-core';
import type { Entity, MaterialComponent, MeshComponent, RigidBodyComponent, TransformComponent } from '@web3d/scene-model';
import { entityVar, type EmitContext } from '../compile/context.ts';

function geometryStatement(ctx: EmitContext, entity: Entity, varName: string): string[] {
  const mesh = entity.components.mesh as MeshComponent;
  const c = (key: string, value: number) => ctx.builder.constantFromConfig(entity.id, key, value);
  const geo = `${varName}_geometry`;
  switch (mesh.shape) {
    case 'sphere':
      return [`const ${geo} = new THREE.SphereGeometry(${c('radius', mesh.radius)}, ${c('segments', mesh.segments)}, ${Math.max(2, Math.round(mesh.segments / 2))});`];
    case 'box':
      return [`const ${geo} = new THREE.BoxGeometry(${c('width', mesh.width)}, ${c('height', mesh.height)}, ${c('depth', mesh.depth)});`];
    case 'cylinder':
      return [`const ${geo} = new THREE.CylinderGeometry(${c('radius', mesh.radius)}, ${c('radius', mesh.radius)}, ${c('height', mesh.height)}, ${c('segments', mesh.segments)});`];
    case 'plane':
      return [`const ${geo} = new THREE.PlaneGeometry(${c('width', mesh.width)}, ${c('height', mesh.height)});`];
    default: {
      let positions: number[] = [];
      try {
        const parsed = JSON.parse(mesh.vertices);
        if (Array.isArray(parsed) && parsed.every((v) => typeof v === 'number')) positions = parsed;
      } catch { /* fallback empty */ }
      const vertexConst = ctx.builder.defineConstant(`${entity.id.toUpperCase()}_VERTICES`, `[${positions.join(', ')}]`);
      return [
        `const ${geo} = new THREE.BufferGeometry();`,
        `${geo}.setAttribute('position', new THREE.Float32BufferAttribute(${vertexConst}, 3));`,
        `${geo}.computeVertexNormals();`,
      ];
    }
  }
}

function materialStatement(ctx: EmitContext, entity: Entity, varName: string): string {
  const mat = entity.components.material as MaterialComponent | undefined;
  const color = ctx.builder.constantFromConfig(entity.id, 'color', mat?.color || '#7aa2f7');
  const roughness = ctx.builder.constantFromConfig(entity.id, 'roughness', mat?.roughness ?? 0.4);
  const metalness = ctx.builder.constantFromConfig(entity.id, 'metalness', mat?.metalness ?? 0.1);
  const wireframe = ctx.builder.constantFromConfig(entity.id, 'wireframe', mat?.wireframe ?? false);
  return `new THREE.MeshStandardMaterial({ color: ${color}, roughness: ${roughness}, metalness: ${metalness}, wireframe: ${wireframe} })`;
}

function transformStatements(ctx: EmitContext, entity: Entity, varName: string): string[] {
  const transform = entity.components.transform as TransformComponent;
  const px = ctx.builder.constantFromConfig(entity.id, 'position_x', transform.position[0]);
  const py = ctx.builder.constantFromConfig(entity.id, 'position_y', transform.position[1]);
  const pz = ctx.builder.constantFromConfig(entity.id, 'position_z', transform.position[2]);
  const rx = ctx.builder.constantFromConfig(entity.id, 'rotation_x', transform.rotation[0]);
  const ry = ctx.builder.constantFromConfig(entity.id, 'rotation_y', transform.rotation[1]);
  const rz = ctx.builder.constantFromConfig(entity.id, 'rotation_z', transform.rotation[2]);
  const sx = ctx.builder.constantFromConfig(entity.id, 'scale_x', transform.scale[0]);
  const sy = ctx.builder.constantFromConfig(entity.id, 'scale_y', transform.scale[1]);
  const sz = ctx.builder.constantFromConfig(entity.id, 'scale_z', transform.scale[2]);
  return [
    `${varName}.position.set(${px}, ${py}, ${pz});`,
    `${varName}.rotation.set(${rx} * DEG_TO_RAD, ${ry} * DEG_TO_RAD, ${rz} * DEG_TO_RAD);`,
    `${varName}.scale.set(${sx}, ${sy}, ${sz});`,
    `${varName}.visible = ${entity.visible ? 'true' : 'false'};`,
  ];
}

export function emitEntityThree(ctx: EmitContext, entity: Entity): string[] {
  const varName = entityVar(entity.id);
  const statements: string[] = [];

  if (entity.components.mesh) {
    statements.push(...geometryStatement(ctx, entity, varName));
    statements.push(`const ${varName} = new THREE.Mesh(${varName}_geometry, ${materialStatement(ctx, entity, varName)});`);
    statements.push(...transformStatements(ctx, entity, varName));
    statements.push(`scene.add(${varName});`);
  } else if (entity.components.light) {
    const light = entity.components.light;
    const color = ctx.builder.constantFromConfig(entity.id, 'color', light.color);
    const intensity = ctx.builder.constantFromConfig(entity.id, 'intensity', light.intensity);
    const type = light.type === 'point' ? 'PointLight' : 'DirectionalLight';
    statements.push(`const ${varName} = new THREE.${type}(${color}, ${intensity});`);
    statements.push(...transformStatements(ctx, entity, varName));
    statements.push(`scene.add(${varName});`);
  } else {
    statements.push(`const ${varName} = new THREE.Group();`);
    statements.push(...transformStatements(ctx, entity, varName));
    statements.push(`scene.add(${varName});`);
  }

  if (entity.components.rigidbody) {
    const rb = entity.components.rigidbody as RigidBodyComponent;
    const desc = rb.type === 'dynamic' ? 'dynamic' : rb.type === 'kinematic' ? 'kinematicPositionBased' : 'fixed';
    const bodyVar = `${varName}_body`;
    statements.push(`const ${bodyVar} = physicsWorld.createRigidBody(RAPIER.RigidBodyDesc.${desc}());`);
    const radius = ctx.builder.constantFromConfig(entity.id, 'collider_radius', Math.max(0.1, entity.components.mesh?.radius || 0.5));
    const mass = ctx.builder.constantFromConfig(entity.id, 'mass', rb.mass);
    const collider = rb.shape === 'sphere' ? `RAPIER.ColliderDesc.ball(${radius})`
      : `RAPIER.ColliderDesc.cuboid(${radius}, ${radius}, ${radius})`;
    statements.push(`physicsWorld.createCollider(${collider}.setMass(${mass}), ${bodyVar});`);
    statements.push(`physicsSyncPairs.push({ mesh: ${varName}, body: ${bodyVar} });`);
    if (rb.forceExpression && rb.forceExpression !== '0') {
      const force = preprocessExpression(rb.forceExpression).js;
      const vector = rb.forceAxis === 'x' ? `{ x: ${force}, y: 0, z: 0 }`
        : rb.forceAxis === 'z' ? `{ x: 0, y: 0, z: ${force} }`
        : `{ x: 0, y: ${force}, z: 0 }`;
      statements.push(`frameCallbacks.push(() => { ${bodyVar}.addForce(${vector}, true); });`);
    }
  }

  if (entity.parentId) {
    statements.push(`${entityVar(entity.parentId)}.add(${varName});`);
  }
  return statements;
}
