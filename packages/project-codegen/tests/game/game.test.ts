import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { createProject, createModePages, resolveEntryPageId, withEntryPage, type GameLevelConfig } from '@web3d/project-model';
import { compileProject, type GeneratedProject, type LicenseTable } from '../../src/index.ts';
import licenseData from '../../../../licenses.json' with { type: 'json' };

const licenseTable = licenseData as unknown as LicenseTable;
const presetLevels: GameLevelConfig[] = createModePages('game').map((page) => page.level!);

function gameProject(options: Parameters<typeof createProject>[0] = {}) {
  const project = createProject({ mode: 'game', ...options });
  const entry = project.pages.find((page) => page.kind === 'level')!;
  return withEntryPage(project, entry.id);
}

interface InputLike { up: boolean; down: boolean; left: boolean; right: boolean; }
interface SnapshotLike {
  status: string; levelIndex: number; goal: string; progress: number; target: number; timeLeft: number; message: string;
}
interface PickupLike { id: number; x: number; z: number; active: boolean; collected: boolean; }
interface HazardLike { id: number; x: number; z: number; radius: number; orbitRadius: number; }
interface CoreLike {
  start(index: number): SnapshotLike;
  stop(): void;
  update(dt: number, input: InputLike): SnapshotLike;
  snapshot(): SnapshotLike;
  readPickups(): PickupLike[];
  readHazards(): HazardLike[];
  getPlayer(): { x: number; z: number };
  getConfig(): GameLevelConfig;
}

function file(result: GeneratedProject, path: string): string {
  const found = result.files.find((item) => item.path === path);
  assert.ok(found, `missing generated file ${path}`);
  return found!.content;
}

function tsErrors(path: string, source: string): string[] {
  const out = ts.transpileModule(source, {
    fileName: path,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.ReactJSX,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
    },
  });
  return (out.diagnostics || [])
    .filter((d) => d.category === ts.DiagnosticCategory.Error)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

function vueErrors(path: string, source: string): string[] {
  const { descriptor, errors } = parse(source, { filename: path });
  if (errors.length) return errors.map((e) => String(e));
  try {
    const script = compileScript(descriptor, { id: 'game-test' });
    if (descriptor.template) {
      const template = compileTemplate({
        source: descriptor.template.content,
        filename: path,
        id: 'game-test',
        compilerOptions: { bindingMetadata: script.bindings },
      });
      if (template.errors.length) return template.errors.map((e) => String(e));
    }
  } catch (error) {
    return [String(error)];
  }
  return [];
}

function loadCore(source: string): { createGameCore: (levels: GameLevelConfig[]) => CoreLike } {
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} as Record<string, unknown> };
  // 仅在测试里执行生成的纯逻辑模块（无 import、无 DOM 依赖）
  new Function('exports', 'module', js)(module.exports, module);
  return module.exports as unknown as { createGameCore: (levels: GameLevelConfig[]) => CoreLike };
}

const NO_INPUT: InputLike = { up: false, down: false, left: false, right: false };

function stepToward(core: CoreLike, target: { x: number; z: number }, dt = 0.05, maxSteps = 1200): void {
  for (let i = 0; i < maxSteps; i += 1) {
    if (core.snapshot().status !== 'playing') return;
    const player = core.getPlayer();
    const dx = target.x - player.x;
    const dz = target.z - player.z;
    if (Math.hypot(dx, dz) < 0.2) return;
    core.update(dt, { up: dz < -0.04, down: dz > 0.04, left: dx < -0.04, right: dx > 0.04 });
  }
}

test('game mode + React + Three.js: emits level select, GameStage and Three runtime without physics deps', async () => {
  const project = gameProject({ mode: 'game', framework: 'react', name: 'arena-quest', engine: 'threejs' });
  const result = await compileProject(project, licenseTable);
  const paths = result.files.map((f) => f.path);
  for (const expected of [
    'src/game/core.ts', 'src/game/runtime.ts', 'src/game/entry.ts', 'src/game/GameStage.tsx', 'src/App.tsx', 'src/main.tsx',
    'src/content.ts', 'src/styles.css', 'index.html', 'vite.config.ts', 'tsconfig.json', 'README.md', 'licenses.json',
  ]) {
    assert.ok(paths.includes(expected), `expected ${expected}`);
  }
  assert.equal(paths.includes('src/scene.ts'), false);
  assert.equal(paths.includes('src/blocks/BlockView.tsx'), false);
  assert.match(file(result, 'src/game/runtime.ts'), /from 'three'/);
  assert.match(file(result, 'src/game/runtime.ts'), /createGame\(canvas: HTMLCanvasElement/);
  assert.match(file(result, 'src/game/runtime.ts'), /function startLevel[\s\S]*?running = true;[\s\S]*?core\.start/);
  assert.match(file(result, 'src/App.tsx'), /LEVELS/);
  assert.match(file(result, 'src/App.tsx'), /ENTRY_LEVEL_INDEX/);
  assert.match(file(result, 'src/App.tsx'), /从入口关卡开始/);
  assert.match(file(result, 'src/game/entry.ts'), /ENTRY_PAGE_ID/);
  assert.match(file(result, 'src/game/GameStage.tsx'), /下一关/);
  assert.match(file(result, 'src/game/GameStage.tsx'), /返回关卡选择/);
  assert.match(file(result, 'src/content.ts'), /GOAL_LABEL/);
  assert.match(file(result, 'index.html'), /^((?!render-canvas)[\s\S])*$/, 'game index.html should not include background scene canvas');
  assert.equal(result.dependencies.three, '0.188.0');
  assert.equal(result.dependencies.react, '19.3.1');
  assert.equal('@dimforge/rapier3d-compat' in result.dependencies, false);
  assert.equal('@babylonjs/core' in result.dependencies, false);
  assert.equal(result.devDependencies['@types/three'], '0.188.0');
  for (const item of result.files.filter((f) => /\.tsx?$/.test(f.path) && !f.path.endsWith('.d.ts'))) {
    assert.deepEqual(tsErrors(item.path, item.content), [], `syntax errors in ${item.path}`);
  }
});

test('game mode + Vue + Babylon.js: emits App.vue/GameStage.vue, Babylon runtime and SFC compiles', async () => {
  const project = gameProject({ mode: 'game', framework: 'vue', name: 'babylon-arena', engine: 'babylonjs' });
  const result = await compileProject(project, licenseTable);
  const paths = result.files.map((f) => f.path);
  assert.ok(paths.includes('src/App.vue'));
  assert.ok(paths.includes('src/game/GameStage.vue'));
  assert.ok(paths.includes('src/game/runtime.ts'));
  assert.equal(paths.includes('src/App.tsx'), false);
  assert.match(file(result, 'src/game/runtime.ts'), /from '@babylonjs\/core'/);
  assert.match(file(result, 'src/game/runtime.ts'), /BABYLON\.Engine/);
  assert.match(file(result, 'src/App.vue'), /GameStage/);
  assert.equal(result.dependencies['@babylonjs/core'], '9.40.0');
  assert.equal(result.dependencies.vue, '3.5.48');
  assert.equal('@babylonjs/havok' in result.dependencies, false);
  assert.equal('three' in result.dependencies, false);
  for (const item of result.files.filter((f) => f.path.endsWith('.vue'))) {
    assert.deepEqual(vueErrors(item.path, item.content), [], `vue errors in ${item.path}`);
  }
  for (const item of result.files.filter((f) => /\.ts$/.test(f.path) && !f.path.endsWith('.d.ts'))) {
    assert.deepEqual(tsErrors(item.path, item.content), [], `syntax errors in ${item.path}`);
  }
});

test('generated content.ts keeps the three multi-level presets with goals and configs', async () => {
  const project = gameProject({ mode: 'game', framework: 'react', name: 'levels', engine: 'threejs' });
  const result = await compileProject(project, licenseTable);
  const content = file(result, 'src/content.ts');
  assert.match(content, /LEVEL 01 · 收集能量/);
  assert.match(content, /LEVEL 02 · 抵达信标/);
  assert.match(content, /LEVEL 03 · 限时生存/);
  assert.match(content, /"goal": "collect"/);
  assert.match(content, /"goal": "reach"/);
  assert.match(content, /"goal": "survive"/);
});

test('generated core simulates collect goal: collects every pickup and wins with reward', async () => {
  const project = gameProject({ mode: 'game', framework: 'react', engine: 'threejs' });
  const result = await compileProject(project, licenseTable);
  const { createGameCore } = loadCore(file(result, 'src/game/core.ts'));
  const core = createGameCore(presetLevels);

  const started = core.start(0);
  assert.equal(started.status, 'playing');
  assert.equal(started.goal, 'collect');
  assert.equal(started.target, 6);
  assert.equal(started.timeLeft, 60);
  const pickups = core.readPickups();
  assert.equal(pickups.length, 6);
  assert.ok(pickups.every((p) => p.active && !p.collected));
  for (const pickup of pickups) {
    assert.ok(Math.hypot(pickup.x, pickup.z) <= presetLevels[0].spawnRadius);
  }

  for (const pickup of pickups) stepToward(core, pickup);
  const snapshot = core.snapshot();
  assert.equal(snapshot.progress, 6);
  assert.equal(snapshot.status, 'won');
  assert.match(snapshot.message, /通关成功/);
  assert.match(snapshot.message, /解锁第二阶段/);
  assert.ok(core.readPickups().every((p) => p.collected));
});

test('generated core simulates reach goal: only the active beacon counts, in order', async () => {
  const { createGameCore } = loadCore((await compileProject(
    gameProject({ mode: 'game', framework: 'react', engine: 'threejs' }), licenseTable,
  )).files.find((f) => f.path === 'src/game/core.ts')!.content);
  const core = createGameCore(presetLevels);
  core.start(1);
  const pickups = core.readPickups();
  assert.equal(pickups.length, 3);
  assert.deepEqual(pickups.map((p) => p.active), [true, false, false]);

  // 先走到第二座信标：未激活，不计数
  stepToward(core, pickups[1]);
  assert.equal(core.snapshot().progress, 0);
  assert.equal(core.snapshot().status, 'playing');

  stepToward(core, pickups[0]);
  assert.equal(core.snapshot().progress, 1);
  assert.equal(core.readPickups()[1].active, true);

  stepToward(core, pickups[1]);
  assert.equal(core.snapshot().progress, 2);
  assert.equal(core.readPickups()[2].active, true);

  stepToward(core, pickups[2]);
  const snapshot = core.snapshot();
  assert.equal(snapshot.progress, 3);
  assert.equal(snapshot.status, 'won');
  assert.match(snapshot.message, /解锁最终挑战/);
});

test('generated core simulates survive goal: survives the target duration and wins', async () => {
  const { createGameCore } = loadCore((await compileProject(
    gameProject({ mode: 'game', framework: 'react', engine: 'threejs' }), licenseTable,
  )).files.find((f) => f.path === 'src/game/core.ts')!.content);
  const core = createGameCore(presetLevels);
  core.start(2);
  assert.equal(core.getConfig().goal, 'survive');
  assert.ok(core.readHazards().length >= 3);
  let snapshot = core.snapshot();
  for (let i = 0; i < 700 && snapshot.status === 'playing'; i += 1) {
    snapshot = core.update(0.05, NO_INPUT);
  }
  assert.equal(snapshot.status, 'won');
  assert.equal(snapshot.progress, 30);
  assert.ok(snapshot.timeLeft <= 0.01);
  assert.match(snapshot.message, /任务完成/);
});

test('generated core fails on timeout and when a hazard hits the player', async () => {
  const { createGameCore } = loadCore((await compileProject(
    gameProject({ mode: 'game', framework: 'react', engine: 'threejs' }), licenseTable,
  )).files.find((f) => f.path === 'src/game/core.ts')!.content);

  const timed = createGameCore([{ goal: 'survive', targetCount: 20, timeLimit: 2, spawnRadius: 9, playerSpeed: 6, reward: 'x' }]);
  timed.start(0);
  let snapshot = timed.snapshot();
  for (let i = 0; i < 60 && snapshot.status === 'playing'; i += 1) snapshot = timed.update(0.05, NO_INPUT);
  assert.equal(snapshot.status, 'lost');
  assert.equal(snapshot.message, '时间耗尽');
  assert.equal(snapshot.timeLeft, 0);

  const chased = createGameCore([{ goal: 'survive', targetCount: 99, timeLimit: 0, spawnRadius: 6, playerSpeed: 18, reward: 'x' }]);
  chased.start(0);
  for (let i = 0; i < 900 && chased.snapshot().status === 'playing'; i += 1) {
    const hazard = chased.readHazards()[0];
    const player = chased.getPlayer();
    chased.update(0.05, {
      up: hazard.z < player.z - 0.04,
      down: hazard.z > player.z + 0.04,
      left: hazard.x < player.x - 0.04,
      right: hazard.x > player.x + 0.04,
    });
  }
  assert.equal(chased.snapshot().status, 'lost');
  assert.equal(chased.snapshot().message, '被危险体击中');
});

test('generated core clamps the player inside the circular arena and is deterministic', async () => {
  const { createGameCore } = loadCore((await compileProject(
    gameProject({ mode: 'game', framework: 'react', engine: 'threejs' }), licenseTable,
  )).files.find((f) => f.path === 'src/game/core.ts')!.content);

  const config: GameLevelConfig = { goal: 'collect', targetCount: 2, timeLimit: 0, spawnRadius: 5, playerSpeed: 50, reward: 'x' };
  const core = createGameCore([config]);
  core.start(0);
  for (let i = 0; i < 30; i += 1) core.update(0.05, { ...NO_INPUT, right: true, down: true });
  const player = core.getPlayer();
  const limit = config.spawnRadius - 0.8;
  assert.ok(Math.hypot(player.x, player.z) <= limit + 1e-6, `player escaped arena: ${JSON.stringify(player)}`);

  const a = createGameCore(presetLevels);
  const b = createGameCore(presetLevels);
  a.start(0);
  b.start(0);
  assert.deepEqual(a.readPickups(), b.readPickups());
  a.start(2);
  b.start(2);
  assert.deepEqual(a.readHazards(), b.readHazards());
});

test('game mode requires an explicitly defined entry and emits a multi-file entry module', async () => {
  const missing = createProject({ mode: 'game', framework: 'react', engine: 'threejs' });
  assert.equal(resolveEntryPageId(missing), null);
  await assert.rejects(() => compileProject(missing, licenseTable), /游戏模式需要先定义入口关卡/);

  const entryPage = missing.pages[1];
  const project = withEntryPage(missing, entryPage.id);
  const result = await compileProject(project, licenseTable);
  assert.equal(result.entryPageId, entryPage.id);
  assert.ok(result.files.length >= 12, 'game output is split into multiple files');
  const entrySource = file(result, 'src/game/entry.ts');
  assert.match(entrySource, new RegExp(`ENTRY_PAGE_ID = "${entryPage.id}"`));
  assert.match(entrySource, /ENTRY_LEVEL_INDEX = 1/);
  assert.match(entrySource, /export const ENTRY_PAGE = /);
  assert.match(file(result, 'src/game/entry.ts'), /from '\.\.\/content'/);
  assert.match(result.files.find((f) => f.path === 'README.md')!.content, /src\/game\/entry\.ts/);
  assert.deepEqual(tsErrors('src/game/entry.ts', entrySource), []);

  const vue = withEntryPage(createProject({ mode: 'game', framework: 'vue', name: 'vue-entry', engine: 'babylonjs' }), missing.pages[2].id);
  const vueResult = await compileProject(vue, licenseTable);
  assert.match(file(vueResult, 'src/game/entry.ts'), /ENTRY_PAGE_ID = "p_level_3"/);
  assert.match(file(vueResult, 'src/game/entry.ts'), /ENTRY_LEVEL_INDEX = 2/);
  assert.match(file(vueResult, 'src/App.vue'), /ENTRY_LEVEL_INDEX/);
  assert.match(file(vueResult, 'src/App.vue'), /从入口关卡开始/);
  assert.equal(vueResult.entryPageId, 'p_level_3');
  assert.match(file(vueResult, 'README.md'), /src\/game\/entry\.ts/);
});
