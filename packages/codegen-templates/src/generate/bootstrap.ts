import type { EngineId } from '@web3d/graph-model';

export interface BootstrapOptions {
  engine: EngineId;
  usesPhysics: boolean;
  hasOrbit: boolean;
}

export interface Bootstrap {
  imports: string[];
  header: string[];
  footer: string[];
}

export function buildBootstrap(options: BootstrapOptions): Bootstrap {
  if (options.engine === 'babylonjs') return babylonBootstrap(options);
  if (options.engine === 'threejs') return threeBootstrap(options);
  return playcanvasBootstrap(options);
}

function babylonBootstrap(options: BootstrapOptions): Bootstrap {
  const imports = ["import * as BABYLON from '@babylonjs/core';"];
  if (options.usesPhysics) imports.push("import HavokPhysics from '@babylonjs/havok';");
  const header = [
    "const renderCanvas = document.getElementById('render-canvas') as HTMLCanvasElement;",
    'const engine = new BABYLON.Engine(renderCanvas, true);',
    'const scene = new BABYLON.Scene(engine);',
    'scene.clearColor = new BABYLON.Color4(0.06, 0.07, 0.1, 1);',
    'const frameCallbacks: Array<(dt: number) => void> = [];',
    'let t = 0;',
  ];
  if (options.usesPhysics) {
    header.push("const havokInstance = await HavokPhysics({ locateFile: () => './vendor/havok.wasm' });");
    header.push('scene.enablePhysics(new BABYLON.Vector3(0, -9.81, 0), new BABYLON.HavokPlugin(true, havokInstance));');
  }
  if (!options.hasOrbit) {
    header.push("const defaultCamera = new BABYLON.ArcRotateCamera('default-camera', -Math.PI / 2, Math.PI / 3, 10, BABYLON.Vector3.Zero(), scene);");
    header.push('defaultCamera.attachControl(renderCanvas, true);');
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
  return { imports, header, footer };
}

function threeBootstrap(options: BootstrapOptions): Bootstrap {
  const imports = ["import * as THREE from 'three';"];
  if (options.hasOrbit) imports.push("import { OrbitControls } from 'three/addons/controls/OrbitControls.js';");
  if (options.usesPhysics) imports.push("import RAPIER from '@dimforge/rapier3d-compat';");
  const header = [
    "const renderCanvas = document.getElementById('render-canvas') as HTMLCanvasElement;",
    'const renderer = new THREE.WebGLRenderer({ canvas: renderCanvas, antialias: true });',
    'renderer.setSize(window.innerWidth, window.innerHeight);',
    'const scene = new THREE.Scene();',
    'scene.background = new THREE.Color(0x0f111a);',
    'const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);',
    'camera.position.set(0, 3, 10);',
    'camera.lookAt(0, 0, 0);',
    'scene.add(new THREE.AmbientLight(0xffffff, 0.6));',
    'const frameCallbacks: Array<(dt: number) => void> = [];',
    'let t = 0;',
  ];
  if (options.usesPhysics) {
    header.push('await RAPIER.init();');
    header.push('const physicsWorld = new RAPIER.World({ x: 0, y: -9.81, z: 0 });');
    header.push('physicsWorld.timestep = FIXED_DT;');
    header.push('const physicsSyncPairs: Array<{ mesh: THREE.Mesh; body: RAPIER.RigidBody }> = [];');
  }
  const footer = [
    'const clock = new THREE.Clock();',
    'renderer.setAnimationLoop(() => {',
    '  const dt = clock.getDelta();',
    '  t += dt;',
    '  for (const callback of frameCallbacks) callback(dt);',
    '  renderer.render(scene, camera);',
    '});',
    "window.addEventListener('resize', () => {",
    '  camera.aspect = window.innerWidth / window.innerHeight;',
    '  camera.updateProjectionMatrix();',
    '  renderer.setSize(window.innerWidth, window.innerHeight);',
    '});',
  ];
  return { imports, header, footer };
}

function playcanvasBootstrap(options: BootstrapOptions): Bootstrap {
  const imports = ["import * as pc from 'playcanvas';"];
  const header = [
    "const renderCanvas = document.getElementById('render-canvas') as HTMLCanvasElement;",
    'const app = new pc.Application(renderCanvas, { graphicsDeviceOptions: { alpha: false, antialias: true } });',
    'app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);',
    'app.setCanvasResolution(pc.RESOLUTION_AUTO);',
    'app.start();',
    'app.scene.ambientLight = new pc.Color(0.25, 0.25, 0.3);',
    'const frameCallbacks: Array<(dt: number) => void> = [];',
    'let t = 0;',
  ];
  if (!options.hasOrbit) {
    header.push("const defaultCamera = new pc.Entity('default-camera');");
    header.push("defaultCamera.addComponent('camera', { clearColor: new pc.Color(0.06, 0.07, 0.1) });");
    header.push('defaultCamera.setLocalPosition(0, 3, 10);');
    header.push('defaultCamera.lookAt(pc.Vec3.ZERO);');
    header.push('app.root.addChild(defaultCamera);');
  }
  const footer = [
    "app.on('update', (dt) => {",
    '  t += dt;',
    '  for (const callback of frameCallbacks) callback(dt);',
    '});',
    "window.addEventListener('resize', () => app.resizeCanvas());",
  ];
  return { imports, header, footer };
}
