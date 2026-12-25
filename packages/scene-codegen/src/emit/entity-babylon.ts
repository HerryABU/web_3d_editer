import { preprocessExpression } from '@web3d/codegen-core';
import type { Entity, MaterialComponent, MeshComponent, RigidBodyComponent, TransformComponent } from '@web3d/scene-model';
import { entityVar, type EmitContext } from '../compile/context.ts';

function meshStatement(ctx: EmitContext, entity: Entity, varName: string): string[] {
  const mesh = entity.components.mesh as MeshComponent;
  const c = (key: string, value: number) => ctx.builder.constantFromConfig(entity.id, key, value);
  const name = JSON.stringify(entity.name);
  switch (mesh.shape) {
    case 'sphere':
      return [`const ${varName} = BABYLON.MeshBuilder.CreateSphere(${name}, { diameter: ${c('radius', mesh.radius)} * 2, segments: ${c('segments', mesh.segments)} }, scene);`];
    case 'box':
      return [`const ${varName} = BABYLON.MeshBuilder.CreateBox(${name}, { width: ${c('width', mesh.width)}, height: ${c('height', mesh.height)}, depth: ${c('depth', mesh.depth)} }, scene);`];
    case 'cylinder':
      return [`const ${varName} = BABYLON.MeshBuilder.CreateCylinder(${name}, { diameter: ${c('radius', mesh.radius)} * 2, height: ${c('height', mesh.height)}, tessellation: ${c('segments', mesh.segments)} }, scene);`];
    case 'plane':
      return [`const ${varName} = BABYLON.MeshBuilder.CreatePlane(${name}, { width: ${c('width', mesh.width)}, height: ${c('height', mesh.height)} }, scene);`];
    default: {
      let positions: number[] = [];
      try {
        const parsed = JSON.parse(mesh.vertices);
        if (Array.isArray(parsed) && parsed.every((v) => typeof v === 'number')) positions = parsed;
      } catch { /* fallback empty */ }
      const vertexConst = ctx.builder.defineConstant(`${entity.id.toUpperCase()}_VERTICES`, `[${positions.join(', ')}]`);
      const indices = positions.length >= 9
        ? Array.from({ length: positions.length / 3 - 2 }, (_, i) => `0, ${i + 1}, ${i + 2}`).join(', ')
        : '0, 1, 2';
      return [
        `const ${varName} = new BABYLON.Mesh(${name}, scene);`,
        `const ${varName}_data = new BABYLON.VertexData();`,
        `${varName}_data.positions = ${vertexConst};`,
        `${varName}_data.indices = [${indices}];`,
        `${varName}_data.applyToMesh(${varName});`,
      ];
    }
  }
}

function transformStatements(ctx: EmitContext, entity: Entity, varName: string): string[] {
  const transform = entity.components.transform as TransformComponent;
  const c = (key: string, value: number) => ctx.builder.constantFromConfig(entity.id, key, value);
  return [
    `${varName}.position = new BABYLON.Vector3(${c('position_x', transform.position[0])}, ${c('position_y', transform.position[1])}, ${c('position_z', transform.position[2])});`,
    `${varName}.rotation = new BABYLON.Vector3(${c('rotation_x', transform.rotation[0])} * DEG_TO_RAD, ${c('rotation_y', transform.rotation[1])} * DEG_TO_RAD, ${c('rotation_z', transform.rotation[2])} * DEG_TO_RAD);`,
    `${varName}.scaling = new BABYLON.Vector3(${c('scale_x', transform.scale[0])}, ${c('scale_y', transform.scale[1])}, ${c('scale_z', transform.scale[2])});`,
    `${varName}.setEnabled(${entity.visible ? 'true' : 'false'});`,
  ];
}

export function emitEntityBabylon(ctx: EmitContext, entity: Entity): string[] {
  const varName = entityVar(entity.id);
  const statements: string[] = [];

  if (entity.components.mesh) {
    statements.push(...meshStatement(ctx, entity, varName));
    statements.push(...transformStatements(ctx, entity, varName));
    if (entity.components.material) {
      const mat = entity.components.material as MaterialComponent;
      const color = ctx.builder.constantFromConfig(entity.id, 'color', mat.color);
      const power = ctx.builder.constantFromConfig(entity.id, 'specular_power', Math.max(1, (1 - mat.roughness) * 64));
      statements.push(`const ${varName}_material = new BABYLON.StandardMaterial(${JSON.stringify(entity.name + '-mat')}, scene);`);
      statements.push(`${varName}_material.diffuseColor = BABYLON.Color3.FromHexString(${color});`);
      statements.push(`${varName}_material.specularPower = ${power};`);
      statements.push(`${varName}.material = ${varName}_material;`);
    }
  } else if (entity.components.light) {
    const light = entity.components.light;
    const color = ctx.builder.constantFromConfig(entity.id, 'color', light.color);
    const intensity = ctx.builder.constantFromConfig(entity.id, 'intensity', light.intensity);
    const transform = entity.components.transform as TransformComponent;
    const px = ctx.builder.constantFromConfig(entity.id, 'position_x', transform.position[0]);
    const py = ctx.builder.constantFromConfig(entity.id, 'position_y', transform.position[1]);
    const pz = ctx.builder.constantFromConfig(entity.id, 'position_z', transform.position[2]);
    const type = light.type === 'point' ? 'PointLight' : 'DirectionalLight';
    statements.push(`const ${varName} = new BABYLON.${type}(${JSON.stringify(entity.name)}, new BABYLON.Vector3(${px}, ${py}, ${pz}), scene);`);
    statements.push(`${varName}.intensity = ${intensity};`);
    statements.push(`${varName}.diffuse = BABYLON.Color3.FromHexString(${color});`);
  } else {
    statements.push(`const ${varName} = new BABYLON.TransformNode(${JSON.stringify(entity.name)}, scene);`);
    statements.push(...transformStatements(ctx, entity, varName));
  }

  if (entity.components.rigidbody) {
    const rb = entity.components.rigidbody as RigidBodyComponent;
    const mass = ctx.builder.constantFromConfig(entity.id, 'mass', rb.mass);
    const friction = ctx.builder.constantFromConfig(entity.id, 'friction', rb.friction);
    const restitution = ctx.builder.constantFromConfig(entity.id, 'restitution', rb.restitution);
    const shape = (rb.shape === 'auto' ? (entity.components.mesh?.shape || 'box') : rb.shape).toUpperCase();
    statements.push(`const ${varName}_body = new BABYLON.PhysicsAggregate(${varName}, BABYLON.PhysicsShapeType.${shape}, { mass: ${mass}, friction: ${friction}, restitution: ${restitution} }, scene);`);
    if (rb.forceExpression && rb.forceExpression !== '0') {
      const force = preprocessExpression(rb.forceExpression).js;
      const vector = rb.forceAxis === 'x' ? `new BABYLON.Vector3(${force}, 0, 0)`
        : rb.forceAxis === 'z' ? `new BABYLON.Vector3(0, 0, ${force})`
        : `new BABYLON.Vector3(0, ${force}, 0)`;
      statements.push(`frameCallbacks.push(() => { ${varName}_body.body.applyForce(${vector}, ${varName}.getAbsolutePosition()); });`);
    }
  }

  if (entity.parentId) {
    statements.push(`${varName}.parent = ${entityVar(entity.parentId)};`);
  }
  return statements;
}
