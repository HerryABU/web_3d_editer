/**
 * Three.js 游戏运行时（生成到独立项目的 src/game/runtime.ts）。
 * 负责：渲染玩家/目标/危险体/场地、键盘输入、帧循环与节流后的 HUD 状态回调。
 */
export function runtimeThreeFile(): string {
  return `// 由 WEB 3D STUDIO 生成：Three.js 游戏运行时（渲染 + 输入 + 帧循环）。
import * as THREE from 'three';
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
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070b16);
  const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 300);
  camera.position.set(0, 17, 15);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0x9fc3ff, 0x0a1020, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(10, 20, 8);
  scene.add(sun);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(16, 64),
    new THREE.MeshStandardMaterial({ color: 0x0e1730, roughness: 0.95, metalness: 0.05 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  scene.add(floor);

  const grid = new THREE.GridHelper(32, 32, 0x35507f, 0x1a2740);
  const gridMaterial = grid.material as THREE.Material;
  gridMaterial.transparent = true;
  gridMaterial.opacity = 0.55;
  scene.add(grid);

  let arenaRing: THREE.Mesh | null = null;

  const playerMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 1.1, 1.1),
    new THREE.MeshStandardMaterial({ color: 0x4c8dff, emissive: 0x1d4ed8, emissiveIntensity: 0.6, roughness: 0.35 }),
  );
  playerMesh.position.y = 0.55;
  scene.add(playerMesh);

  const pickupGeometry = new THREE.OctahedronGeometry(0.5, 0);
  const hazardGeometry = new THREE.SphereGeometry(1, 24, 18);
  const pickupMeshes: THREE.Mesh[] = [];
  const hazardMeshes: THREE.Mesh[] = [];

  function ensurePool(pool: THREE.Mesh[], count: number, make: (index: number) => THREE.Mesh): void {
    while (pool.length < count) {
      const mesh = make(pool.length);
      pool.push(mesh);
      scene.add(mesh);
    }
    pool.forEach((mesh, index) => {
      mesh.visible = index < count;
    });
  }

  function rebuildArena(): void {
    if (arenaRing) {
      scene.remove(arenaRing);
      arenaRing.geometry.dispose();
      (arenaRing.material as THREE.Material).dispose();
      arenaRing = null;
    }
    const radius = core.getConfig().spawnRadius;
    arenaRing = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(0.1, radius - 0.14), radius, 72),
      new THREE.MeshBasicMaterial({ color: 0x4c8dff, side: THREE.DoubleSide }),
    );
    arenaRing.rotation.x = -Math.PI / 2;
    arenaRing.position.y = 0.02;
    scene.add(arenaRing);
  }

  function syncWorld(time: number): void {
    const cfg = core.getConfig();
    const pickups = core.readPickups();
    const hazards = core.readHazards();

    ensurePool(pickupMeshes, pickups.length, () => {
      const material = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.1 });
      return new THREE.Mesh(pickupGeometry, material);
    });
    pickups.forEach((pickup, index) => {
      const mesh = pickupMeshes[index];
      mesh.visible = !pickup.collected;
      mesh.position.set(pickup.x, 0.85 + Math.sin(time * 2.4 + pickup.id) * 0.12, pickup.z);
      mesh.rotation.y = time * 1.8 + pickup.id;
      const material = mesh.material as THREE.MeshStandardMaterial;
      const activeHex = cfg.goal === 'reach' ? 0xffd166 : 0x7fe0a8;
      const hex = pickup.active ? activeHex : 0x4a5d85;
      material.color.setHex(hex);
      material.emissive.setHex(hex);
      material.emissiveIntensity = pickup.active ? 0.65 : 0.15;
    });

    ensurePool(hazardMeshes, hazards.length, () => new THREE.Mesh(
      hazardGeometry,
      new THREE.MeshStandardMaterial({ color: 0xff4d4d, emissive: 0xb91c1c, emissiveIntensity: 0.8, roughness: 0.3 }),
    ));
    hazards.forEach((hazard, index) => {
      const mesh = hazardMeshes[index];
      mesh.visible = true;
      mesh.scaling.setScalar(hazard.radius);
      mesh.position.set(hazard.x, 0.6, hazard.z);
    });

    const player = core.getPlayer();
    playerMesh.position.set(player.x, 0.55, player.z);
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

  function resize(): void {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    if (width <= 0 || height <= 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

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
  let last = performance.now();
  let frame = 0;

  function tick(now: number): void {
    if (disposed) return;
    frame = requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    elapsed += dt;
    if (running) emit(core.update(dt, input));
    syncWorld(elapsed);
    renderer.render(scene, camera);
  }

  resize();
  frame = requestAnimationFrame(tick);

  function startLevel(levelIndex: number): void {
    running = true;
    lastKey = '';
    last = performance.now();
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
    cancelAnimationFrame(frame);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', resize);
    for (const mesh of [...pickupMeshes, ...hazardMeshes]) {
      scene.remove(mesh);
      (mesh.material as THREE.Material).dispose();
    }
    pickupMeshes.length = 0;
    hazardMeshes.length = 0;
    pickupGeometry.dispose();
    hazardGeometry.dispose();
    playerMesh.geometry.dispose();
    (playerMesh.material as THREE.Material).dispose();
    floor.geometry.dispose();
    (floor.material as THREE.Material).dispose();
    grid.geometry.dispose();
    (grid.material as THREE.Material).dispose();
    if (arenaRing) {
      arenaRing.geometry.dispose();
      (arenaRing.material as THREE.Material).dispose();
    }
    renderer.dispose();
  }

  return { startLevel, stop, dispose };
}
`;
}
