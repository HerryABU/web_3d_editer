import { dependenciesForGraph } from '@web3d/codegen-templates';
import type { SceneDocument } from '@web3d/scene-model';
import type { EmitContext } from '../compile/context.ts';

export interface SceneBootstrap {
  imports: string[];
  header: string[];
  footer: string[];
  dependencies: Record<string, string>;
}

export function bootstrapForScene(ctx: EmitContext): SceneBootstrap {
  const deps = dependenciesForGraph({
    schemaVersion: 1,
    engine: ctx.scene.engine,
    name: ctx.scene.name,
    nodes: ctx.usesPhysics ? [{ id: 'physics', type: 'physics-step', position: { x: 0, y: 0 }, config: {} }] : [],
    edges: [],
  });
  return ctx.scene.engine === 'threejs' ? threeBootstrap(ctx, deps) : babylonBootstrap(ctx, deps);
}

function threeBootstrap(ctx: EmitContext, dependencies: Record<string, string>): SceneBootstrap {
  const imports = ["import * as THREE from 'three';", "import { OrbitControls } from 'three/addons/controls/OrbitControls.js';"];
  if (ctx.usesPhysics) imports.push("import RAPIER from '@dimforge/rapier3d-compat';");
  const scene = ctx.scene;
  const header = [
    "const renderCanvas = document.getElementById('render-canvas') as HTMLCanvasElement;",
    'const renderer = new THREE.WebGLRenderer({ canvas: renderCanvas, antialias: true });',
    'renderer.setSize(window.innerWidth, window.innerHeight);',
    'renderer.shadowMap.enabled = true;',
    'const scene = new THREE.Scene();',
    `scene.background = new THREE.Color(${JSON.stringify(scene.environment.background)});`,
    'let camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);',
    'camera.position.set(0, 5, 12);',
    'const controls = new OrbitControls(camera, renderer.domElement);',
    'controls.enableDamping = true;',
    'scene.add(new THREE.AmbientLight(0xffffff, 0.45));',
    'const frameCallbacks: Array<(dt: number) => void> = [];',
    'let t = 0;',
  ];
  if (scene.environment.grid) {
    header.push('const gridHelper = new THREE.GridHelper(40, 40, 0x4b5b78, 0x263148);');
    header.push('scene.add(gridHelper);');
  }
  if (ctx.usesPhysics) {
    header.push('await RAPIER.init();');
    header.push(`const physicsWorld = new RAPIER.World({ x: ${scene.environment.gravity[0]}, y: ${scene.environment.gravity[1]}, z: ${scene.environment.gravity[2]} });`);
    header.push('physicsWorld.timestep = FIXED_DT;');
    header.push('const physicsSyncPairs: Array<{ mesh: THREE.Object3D; body: RAPIER.RigidBody }> = [];');
  }
  const footer = [
    'const clock = new THREE.Clock();',
    'renderer.setAnimationLoop(() => {',
    '  const dt = clock.getDelta();',
    '  t += dt;',
    '  for (const callback of frameCallbacks) callback(dt);',
    '  controls.update();',
    '  renderer.render(scene, camera);',
    '});',
    "window.addEventListener('resize', () => {",
    '  camera.aspect = window.innerWidth / window.innerHeight;',
    '  camera.updateProjectionMatrix();',
    '  renderer.setSize(window.innerWidth, window.innerHeight);',
    '});',
  ];
  return { imports, header, footer, dependencies };
}

function babylonBootstrap(ctx: EmitContext, dependencies: Record<string, string>): SceneBootstrap {
  const imports = ["import * as BABYLON from '@babylonjs/core';"];
  if (ctx.usesPhysics) imports.push("import HavokPhysics from '@babylonjs/havok';");
  const scene = ctx.scene;
  const header = [
    "const renderCanvas = document.getElementById('render-canvas') as HTMLCanvasElement;",
    'const engine = new BABYLON.Engine(renderCanvas, true);',
    'const scene = new BABYLON.Scene(engine);',
    `scene.clearColor = BABYLON.Color4.FromHexString(${JSON.stringify(scene.environment.background + 'ff')});`,
    'let camera = new BABYLON.ArcRotateCamera(\'editor-camera\', -Math.PI / 2, Math.PI / 3, 12, BABYLON.Vector3.Zero(), scene);',
    'camera.attachControl(renderCanvas, true);',
    'const ambient = new BABYLON.HemisphericLight(\'ambient\', new BABYLON.Vector3(0, 1, 0), scene);',
    'ambient.intensity = 0.45;',
    'const frameCallbacks: Array<(dt: number) => void> = [];',
    'let t = 0;',
  ];
  if (ctx.usesPhysics) {
    header.push("const havokInstance = await HavokPhysics({ locateFile: () => './vendor/havok.wasm' });");
    header.push(`scene.enablePhysics(new BABYLON.Vector3(${scene.environment.gravity.join(', ')}), new BABYLON.HavokPlugin(true, havokInstance));`);
  }
  const footer = [
    'engine.runRenderLoop(() => {',
    '  const dt = engine.getDeltaTime() / 1000;',
    '  t += dt;',
    '  for (const callback of frameCallbacks) callback(dt);',
    '  scene.render();',
    '});',
    "window.addEventListener('resize', () => engine.resize());",
  ];
  return { imports, header, footer, dependencies };
}
