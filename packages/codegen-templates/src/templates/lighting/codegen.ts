import type { NodeCodegen, TemplateWithCodegen } from '../../registry/types.ts';
import { lightingDescriptors } from './descriptor.ts';
import { hexToRgb } from './shared.ts';

function has(ctx: Parameters<NodeCodegen>[0], id: string): boolean {
  return ctx.node.type === id;
}

const codegen: NodeCodegen = (ctx): Record<string, string> => {
  const statements: string[] = [];
  if (has(ctx, 'lighting-directional')) {
    const intensity = ctx.constant('intensity', ctx.config('intensity'));
    const colorHex = String(ctx.config('color'));
    const color = ctx.constant('color', JSON.stringify(colorHex));
    const [r, g, b] = hexToRgb(colorHex);
    const lightVar = ctx.outputVar('light');
    if (ctx.engine === 'babylonjs') {
      statements.push(`const ${lightVar} = new BABYLON.DirectionalLight(${ctx.builder.literal(ctx.node.id)}, new BABYLON.Vector3(-0.5, -1, -0.5), scene);`);
      statements.push(`${lightVar}.intensity = ${intensity};`);
      statements.push(`${lightVar}.diffuse = BABYLON.Color3.FromHexString(${color});`);
    } else if (ctx.engine === 'threejs') {
      statements.push(`const ${lightVar} = new THREE.DirectionalLight(${color}, ${intensity});`);
      statements.push(`${lightVar}.position.set(4, 8, 5);`);
      statements.push(`scene.add(${lightVar});`);
    } else {
      const rgb = ctx.constant('color_rgb', `new pc.Color(${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)})`);
      statements.push(`const ${lightVar} = new pc.Entity(${ctx.builder.literal(ctx.node.id)});`);
      statements.push(`${lightVar}.addComponent('light', { type: 'directional', color: ${rgb}, intensity: ${intensity} });`);
      statements.push(`app.root.addChild(${lightVar});`);
    }
    ctx.builder.addNodeBlock(ctx.node.id, statements);
    return { light: lightVar };
  }

  const mesh = ctx.inputs.mesh;
  if (!mesh) throw new Error(`${ctx.node.id} requires a connected mesh`);
  const colorHex = String(ctx.config('color'));
  const color = ctx.constant('color', JSON.stringify(colorHex));
  const roughness = ctx.constant('roughness', ctx.config('roughness'));
  const [r, g, b] = hexToRgb(colorHex);
  const materialVar = ctx.outputVar('material');
  if (ctx.engine === 'babylonjs') {
    statements.push(`const ${materialVar} = new BABYLON.StandardMaterial(${ctx.builder.literal(ctx.node.id)}, scene);`);
    statements.push(`${materialVar}.diffuseColor = BABYLON.Color3.FromHexString(${color});`);
    statements.push(`${materialVar}.specularPower = ${roughness} * 64;`);
    statements.push(`${mesh}.material = ${materialVar};`);
  } else if (ctx.engine === 'threejs') {
    statements.push(`const ${materialVar} = new THREE.MeshStandardMaterial({ color: ${color}, roughness: ${roughness} });`);
    statements.push(`${mesh}.material = ${materialVar};`);
  } else {
    const rgb = ctx.constant('color_rgb', `new pc.Color(${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)})`);
    statements.push(`const ${materialVar} = new pc.StandardMaterial();`);
    statements.push(`${materialVar}.diffuse = ${rgb};`);
    statements.push(`${materialVar}.gloss = 1 - ${roughness};`);
    statements.push(`${materialVar}.update();`);
    statements.push(`${mesh}.render.material = ${materialVar};`);
  }
  ctx.builder.addNodeBlock(ctx.node.id, statements);
  return { mesh, material: materialVar };
};

export function lightingTemplates(): TemplateWithCodegen[] {
  const result: TemplateWithCodegen[] = [];
  for (const engine of ['babylonjs', 'threejs', 'playcanvas'] as const) {
    for (const descriptor of lightingDescriptors(engine)) {
      result.push({ descriptor, codegen });
    }
  }
  return result;
}
