/**
 * Babylon.js 游戏运行时（生成到独立项目的 src/game/runtime.ts）。
 * 与 Three.js 运行时暴露完全相同的 createGame(canvas, hooks) 接口。
 */
export function runtimeBabylonFile(): string {
  return `// 由 WEB 3D STUDIO 生成：Babylon.js 游戏运行时（渲染 + 输入 + 帧循环）。
import * as BABYLON from '@babylonjs/core';
import { PAGES } from '../content';
import { createGameCore, type GameSnapshot, type InputState } from './core';

export interface GameHooks {
  onUpdate: (snapshot: GameSnapshot) => void;
}

export interface GameHandle {
  startLevel: (levelIndex: number) => void;
  stop: () => void;
  dispose: () => void;
}

const LEVELS = PAGES.filter((page) => page.kind === 'level' && page.level).map((page) => page.level!);

export function createGame(canvas: HTMLCanvasElement, hooks: GameHooks): GameHandle {
  const core = createGameCore(LEVELS);
  const engine = new BABYLON.Engine(canvas, true);
  const scene = new BABYLON.Scene(engine);
  scene.clearColor = new BABYLON.Color4(0.027, 0.043, 0.086, 1);

  const camera = new BABYLON.FreeCamera('game-camera', new BABYLON.Vector3(0, 17, 15), scene);
  camera.setTarget(BABYLON.Vector3.Zero());
  camera.minZ = 0.1;

  const hemi = new BABYLON.HemisphericLight('hemi', new BABYLON.Vector3(0, 1, 0), scene);
  hemi.intensity = 0.95;
  const sun = new BABYLON.DirectionalLight('sun', new BABYLON.Vector3(-0.5, -1, -0.4), scene);
  sun.intensity = 1.4;

  const floor = BABYLON.MeshBuilder.CreateDisc('floor', { radius: 16, tessellation: 56 }, scene);
  floor.rotation.x = Math.PI / 2;
  floor.position.y = -0.02;
  const floorMat = new BABYLON.StandardMaterial('floor-mat', scene);
  floorMat.diffuseColor = new BABYLON.Color3(0.055, 0.09, 0.19);
  floorMat.specularColor = new BABYLON.Color3(0, 0, 0);
  floor.material = floorMat;

  const ringMat = new BABYLON.StandardMaterial('ring-mat', scene);
  ringMat.emissiveColor = new BABYLON.Color3(0.3, 0.55, 1);
  ringMat.diffuseColor = new BABYLON.Color3(0.1, 0.2, 0.45);
  const ringMeshes: BABYLON.Mesh[] = [];

  const playerMesh = BABYLON.MeshBuilder.CreateBox('player', { size: 1.1 }, scene);
  playerMesh.position.y = 0.55;
  const playerMat = new BABYLON.StandardMaterial('player-mat', scene);
  playerMat.emissiveColor = new BABYLON.Color3(0.18, 0.4, 0.95);
  playerMat.diffuseColor = new BABYLON.Color3(0.3, 0.55, 1);
  playerMesh.material = playerMat;

  const pickupMeshes: BABYLON.Mesh[] = [];
  const hazardMeshes: BABYLON.Mesh[] = [];

  function ensurePool(pool: BABYLON.Mesh[], count: number, make: (index: number) => BABYLON.Mesh): void {
    while (pool.length < count) pool.push(make(pool.length));
    pool.forEach((mesh, index) => mesh.setEnabled(index < count));
  }

  function rebuildArena(): void {
    for (const ring of ringMeshes) ring.dispose();
    ringMeshes.length = 0;
    const radius = core.getConfig().spawnRadius;
    const radii = [radius * 0.36, radius * 0.68, radius];
    radii.forEach((value, index) => {
      const torus = BABYLON.MeshBuilder.CreateTorus(
        'ring-' + index,
        { diameter: value * 2, thickness: index === radii.length - 1 ? 0.18 : 0.06, tessellation: 64 },
        scene,
      );
      torus.position.y = 0.03;
      torus.material = ringMat;
      ringMeshes.push(torus);
    });
  }

  function syncWorld(time: number): void {
    const cfg = core.getConfig();
    const pickups = core.readPickups();
    const hazards = core.readHazards();

    ensurePool(pickupMeshes, pickups.length, () => {
      const mesh = BABYLON.MeshBuilder.CreatePolyhedron('pickup', { type: 1, size: 0.6 }, scene);
      const mat = new BABYLON.StandardMaterial('pickup-mat', scene);
      mat.specularColor = new BABYLON.Color3(0.2, 0.2, 0.2);
      mesh.material = mat;
      return mesh;
    });
    pickups.forEach((pickup, index) => {
      const mesh = pickupMeshes[index];
      mesh.setEnabled(!pickup.collected);
      mesh.position.set(pickup.x, 0.9 + Math.sin(time * 2.4 + pickup.id) * 0.12, pickup.z);
      mesh.rotation.y = time * 1.8 + pickup.id;
      const mat = mesh.material as BABYLON.StandardMaterial;
      const activeHex = cfg.goal === 'reach' ? 0xffd166 : 0x7fe0a8;
      const hex = pickup.active ? activeHex : 0x4a5d85;
      const color = BABYLON.Color3.FromHexString('#' + hex.toString(16).padStart(6, '0'));
      mat.diffuseColor = color;
      mat.emissiveColor = color.scale(pickup.active ? 0.7 : 0.2);
    });

    ensurePool(hazardMeshes, hazards.length, () => {
      const mesh = BABYLON.MeshBuilder.CreateSphere('hazard', { diameter: 2, segments: 20 }, scene);
      const mat = new BABYLON.StandardMaterial('hazard-mat', scene);
      mat.diffuseColor = new BABYLON.Color3(1, 0.3, 0.3);
      mat.emissiveColor = new BABYLON.Color3(0.72, 0.12, 0.12);
      mesh.material = mat;
      return mesh;
    });
    hazards.forEach((hazard, index) => {
      const mesh = hazardMeshes[index];
      mesh.setEnabled(true);
      mesh.scaling.setAll(hazard.radius);
      mesh.position.set(hazard.x, 0.6, hazard.z);
    });

    const player = core.getPlayer();
    playerMesh.position.x = player.x;
    playerMesh.position.z = player.z;
  }

  const input: InputState = { up: false, down: false, left: false, right: false };
  const keyMap: Record<string, keyof InputState> = {
    KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  };
  function onKeyDown(event: KeyboardEvent): void {
    const key = keyMap[event.code];
    if (!key) return;
    input[key] = true;
    if (event.code.indexOf('Arrow') === 0) event.preventDefault();
  }
  function onKeyUp(event: KeyboardEvent): void {
    const key = keyMap[event.code];
    if (key) input[key] = false;
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  let lastKey = '';
  function emit(snapshot: GameSnapshot): void {
    const key = snapshot.status + '|' + snapshot.levelIndex + '|' + snapshot.progress + '|' + snapshot.timeLeft.toFixed(1) + '|' + snapshot.message;
    if (key === lastKey) return;
    lastKey = key;
    hooks.onUpdate(snapshot);
  }

  let disposed = false;
  let running = true;
  let elapsed = 0;

  engine.runRenderLoop(() => {
    if (disposed) return;
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    elapsed += dt;
    if (running) emit(core.update(dt, input));
    syncWorld(elapsed);
    scene.render();
  });

  function onResize(): void {
    engine.resize();
  }
  window.addEventListener('resize', onResize);
  engine.resize();

  function startLevel(levelIndex: number): void {
    running = true;
    lastKey = '';
    const snapshot = core.start(levelIndex);
    rebuildArena();
    syncWorld(elapsed);
    emit(snapshot);
  }

  function stop(): void {
    running = false;
    core.stop();
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', onResize);
    engine.stopRenderLoop();
    scene.dispose();
    engine.dispose();
  }

  return { startLevel, stop, dispose };
}
`;
}
