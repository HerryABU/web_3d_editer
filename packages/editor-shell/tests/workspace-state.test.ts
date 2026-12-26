import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultScene, type SceneDocument } from '@web3d/scene-model';
import { coerceProject, createProject, type ProjectDocument } from '@web3d/project-model';
import {
  createWorkspaceState, prefersPages, workspaceReducer, type WorkspaceAction, type WorkspaceState,
} from '../src/app/workspace-state.ts';

function run(state: WorkspaceState, ...actions: WorkspaceAction[]): WorkspaceState {
  return actions.reduce(workspaceReducer, state);
}

function current(state: WorkspaceState): ProjectDocument {
  return state.history.present;
}

test('default workspace hosts a project document with pages, scene and framework', () => {
  const state = createWorkspaceState('threejs');
  assert.equal(current(state).mode, 'project');
  assert.equal(current(state).framework, 'react');
  assert.ok(current(state).pages.length >= 1);
  assert.equal(state.selectedPageId, current(state).pages[0].id);
  assert.equal(state.leftTab, 'scene');
  assert.equal(prefersPages('document'), true);
  assert.equal(prefersPages('game'), true);
  assert.equal(prefersPages('demo'), false);
  assert.match(state.console[0].text, /项目模式/);
});

test('switching project modes keeps scene/name, rebuilds pages and flips workspace to pages', () => {
  const initial = createWorkspaceState('threejs');
  const renamed = run(initial, { type: 'rename-project', name: 'Arena Quest' });
  assert.equal(current(renamed).name, 'Arena Quest');
  assert.equal(current(renamed).scene.name, 'Arena Quest');
  assert.equal(renamed.history.past.length, 1);

  const game = run(renamed, { type: 'set-mode', mode: 'game' });
  assert.equal(current(game).mode, 'game');
  assert.equal(current(game).name, 'Arena Quest');
  assert.equal(current(game).scene, current(renamed).scene);
  assert.equal(current(game).pages.length, 3);
  assert.ok(current(game).pages.every((page) => page.kind === 'level' && page.level));
  assert.equal(game.leftTab, 'pages');
  assert.equal(game.rightTab, 'page');
  assert.equal(game.selectedPageId, current(game).pages[0].id);
  assert.match(game.console.at(-1)!.text, /游戏模式/);

  const same = run(game, { type: 'set-mode', mode: 'game' });
  assert.equal(same, game, 'same mode is a no-op');

  const doc = run(game, { type: 'set-mode', mode: 'document' });
  assert.ok(current(doc).pages.every((page) => page.kind === 'slide'));
  assert.equal(current(doc).scene, current(game).scene, 'scene survives mode switches');

  const demo = run(doc, { type: 'set-mode', mode: 'demo' });
  assert.equal(current(demo).pages.length, 1);
  assert.equal(demo.leftTab, 'scene');
  assert.equal(current(demo).scene, current(game).scene);
});

test('framework toggle updates dynamic text framework and is undoable', () => {
  const initial = createWorkspaceState('threejs');
  const vue = run(initial, { type: 'set-framework', framework: 'vue' });
  assert.equal(current(vue).framework, 'vue');
  assert.match(vue.history.label, /Vue/);
  assert.match(vue.console.at(-1)!.text, /Vue 3\.5\.48/);
  assert.equal(run(vue, { type: 'set-framework', framework: 'vue' }), vue);

  const undone = run(vue, { type: 'undo' });
  assert.equal(current(undone).framework, 'react');
  const redone = run(undone, { type: 'redo' });
  assert.equal(current(redone).framework, 'vue');
});

test('page mutations add, duplicate, reorder, update and remove pages with valid selection', () => {
  let state = run(createWorkspaceState('threejs'), { type: 'set-mode', mode: 'document' });
  const firstId = current(state).pages[0].id;

  state = run(state, { type: 'add-page', kind: 'slide' });
  assert.equal(current(state).pages.length, 4);
  assert.equal(state.selectedPageId, current(state).pages[3].id);
  assert.match(current(state).pages[3].title, /新页面/);

  const selected = state.selectedPageId!;
  state = run(state, { type: 'duplicate-page', pageId: selected });
  assert.equal(current(state).pages.length, 5);
  assert.match(current(state).pages.find((p) => p.id === state.selectedPageId)!.title, /副本/);

  state = run(state, { type: 'update-page', pageId: firstId, patch: { title: '封面', subtitle: '年度汇报' } });
  assert.equal(current(state).pages[0].title, '封面');
  assert.equal(current(state).pages[0].subtitle, '年度汇报');

  state = run(state, { type: 'move-page', pageId: firstId, direction: 1 });
  assert.equal(current(state).pages[1].id, firstId);
  state = run(state, { type: 'move-page', pageId: firstId, direction: -1 });
  assert.equal(current(state).pages[0].id, firstId);

  const before = current(state).pages.map((p) => p.id);
  state = run(state, { type: 'remove-page', pageId: selected });
  assert.equal(current(state).pages.length, before.length - 1);
  assert.ok(!current(state).pages.some((p) => p.id === selected));

  // 只剩一页时拒绝删除
  while (current(state).pages.length > 1) {
    state = run(state, { type: 'remove-page', pageId: current(state).pages[current(state).pages.length - 1].id });
  }
  const last = current(state).pages[0].id;
  state = run(state, { type: 'remove-page', pageId: last });
  assert.equal(current(state).pages.length, 1);
});

test('text blocks and game level configuration edit through history with coalescing', () => {
  let state = run(createWorkspaceState('threejs'), { type: 'set-mode', mode: 'game' });
  const pageId = current(state).pages[0].id;
  const initialBlocks = current(state).pages[0].blocks.length;

  state = run(state, { type: 'add-block', pageId, blockType: 'heading' });
  assert.equal(current(state).pages[0].blocks.length, initialBlocks + 1);
  const blockId = state.selectedBlockId!;
  const heading = current(state).pages[0].blocks.find((b) => b.id === blockId)!;
  assert.equal(heading.type, 'heading');

  state = run(state, { type: 'update-block', pageId, blockId, patch: { text: '第一关：收集能量' } });
  assert.equal(current(state).pages[0].blocks.find((b) => b.id === blockId)!.type, 'heading');
  assert.match(JSON.stringify(current(state).pages[0].blocks.find((b) => b.id === blockId)), /第一关：收集能量/);
  const pastAfterEdit = state.history.past.length;
  state = run(state, { type: 'update-block', pageId, blockId, patch: { text: '第一关：收集 6 个能量核心' } });
  assert.equal(state.history.past.length, pastAfterEdit, 'rapid edits within the same label coalesce');

  state = run(state, { type: 'move-block', pageId, blockId, direction: -1 });
  assert.equal(current(state).pages[0].blocks[initialBlocks - 1].id, blockId);
  state = run(state, { type: 'move-block', pageId, blockId, direction: 1 });
  assert.equal(current(state).pages[0].blocks[initialBlocks].id, blockId);

  state = run(state, { type: 'update-level', pageId, patch: { goal: 'survive', targetCount: 0, timeLimit: 45, reward: '终极徽章' } });
  const level = current(state).pages[0].level!;
  assert.equal(level.goal, 'survive');
  assert.equal(level.targetCount, 1, 'targetCount is clamped to at least 1');
  assert.equal(level.timeLimit, 45);
  assert.equal(level.reward, '终极徽章');

  state = run(state, { type: 'remove-block', pageId, blockId });
  assert.equal(state.selectedBlockId, null);
  assert.ok(!current(state).pages[0].blocks.some((b) => b.id === blockId));
});

test('scene commits update nested scene while undo restores pages and reconciles selection', () => {
  let state = createWorkspaceState('babylonjs');
  const scene = current(state).scene;
  const renamedScene: SceneDocument = { ...scene, name: 'renamed-scene' };
  state = run(state, { type: 'commit-scene', scene: renamedScene, label: '重命名场景' });
  assert.equal(current(state).scene.name, 'renamed-scene');
  assert.equal(current(state).name, 'web3d-project', 'scene-only commits keep the project name');

  state = run(state, { type: 'add-page' });
  const addedPage = state.selectedPageId!;
  state = run(state, { type: 'undo' });
  assert.ok(!current(state).pages.some((p) => p.id === addedPage));
  assert.notEqual(state.selectedPageId, addedPage, 'selection falls back to an existing page');

  state = run(state, { type: 'redo' });
  assert.ok(current(state).pages.some((p) => p.id === addedPage));
});

test('select-page switches right tab to page and keeps block selection valid', () => {
  let state = run(createWorkspaceState('threejs'), { type: 'set-mode', mode: 'document' });
  const second = current(state).pages[1].id;
  state = run(state, { type: 'select-page', id: second });
  assert.equal(state.selectedPageId, second);
  assert.equal(state.rightTab, 'page');
  assert.equal(state.centerView, 'pages');
  const blockId = current(state).pages[1].blocks[0].id;
  state = run(state, { type: 'select-block', id: blockId });
  assert.equal(state.selectedBlockId, blockId);
  assert.equal(run(state, { type: 'select-page', id: 'missing' }), state);
});

test('engine switch rebuilds the scene but preserves mode, framework and project name', () => {
  let state = createWorkspaceState('threejs');
  state = run(state, { type: 'rename-project', name: 'Keep Me' }, { type: 'set-framework', framework: 'vue' });
  state = run(state, { type: 'new-project', engine: 'babylonjs' });
  assert.equal(current(state).scene.engine, 'babylonjs');
  assert.equal(current(state).name, 'Keep Me');
  assert.equal(current(state).framework, 'vue');
  assert.equal(state.history.past.length, 0);
  assert.match(state.console.at(-1)!.text, /Babylon\.js/);
});

test('loading legacy scene JSON or a new project document is coerced safely', () => {
  const legacy = createDefaultScene('threejs');
  const coerced = coerceProject(legacy, { framework: 'vue' });
  assert.ok(coerced);
  const state = run(createWorkspaceState('threejs'), { type: 'load-project', project: coerced! });
  assert.equal(current(state).mode, 'project');
  assert.equal(current(state).scene, legacy);
  assert.equal(current(state).framework, 'vue');
  assert.equal(state.history.past.length, 0);
  assert.equal(state.selectedPageId, current(state).pages[0].id);

  const docProject = createProject({ mode: 'document', framework: 'react', name: 'Deck' });
  const loaded = run(state, { type: 'load-project', project: docProject });
  assert.equal(current(loaded).mode, 'document');
  assert.equal(loaded.leftTab, 'pages');
  assert.equal(loaded.centerView, 'pages');
  assert.match(loaded.console.at(-1)!.text, /Deck/);
});

test('create-from-template builds a ready-to-edit project with chosen framework and engine', () => {
  const state = run(createWorkspaceState('threejs'), {
    type: 'create-from-template', templateId: 'doc-teaching', framework: 'vue', engine: 'babylonjs',
  });
  assert.equal(current(state).mode, 'document');
  assert.equal(current(state).framework, 'vue');
  assert.equal(current(state).scene.engine, 'babylonjs');
  assert.equal(current(state).pages.length, 4);
  assert.equal(state.leftTab, 'pages');
  assert.equal(state.centerView, 'pages');
  assert.equal(state.rightTab, 'page');
  assert.equal(state.selectedPageId, current(state).pages[0].id);
  assert.equal(state.history.past.length, 0);
  assert.match(state.console.at(-1)!.text, /教学课件/);
  assert.match(state.console.at(-1)!.text, /Vue/);
  assert.equal(run(state, { type: 'create-from-template', templateId: 'missing', framework: 'react', engine: 'threejs' }), state);

  const game = run(createWorkspaceState('threejs'), {
    type: 'create-from-template', templateId: 'game-arena', framework: 'react', engine: 'threejs',
  });
  assert.equal(current(game).mode, 'game');
  assert.equal(current(game).pages.length, 3);
  assert.equal(game.centerView, 'pages');
});

test('apply-layout swaps the page blocks, clears block selection and is undoable', () => {
  let state = run(createWorkspaceState('threejs'), { type: 'set-mode', mode: 'document' });
  const pageId = current(state).pages[0].id;
  state = run(state, { type: 'apply-layout', pageId, layoutId: 'stats' });
  assert.equal(current(state).pages[0].blocks.length, 4);
  assert.deepEqual(current(state).pages[0].blocks.map((b) => b.type), ['paragraph', 'stat', 'stat', 'stat']);
  assert.equal(state.selectedBlockId, null);
  assert.match(state.history.label, /版式/);

  state = run(state, { type: 'undo' });
  assert.ok(current(state).pages[0].blocks.some((b) => b.type === 'button'));

  const game = run(createWorkspaceState('threejs'), { type: 'set-mode', mode: 'game' });
  assert.equal(run(game, { type: 'apply-layout', pageId: current(game).pages[0].id, layoutId: 'cover' }), game);
});

test('reorder-page, duplicate-block and reorder-block flow through history', () => {
  let state = run(createWorkspaceState('threejs'), { type: 'set-mode', mode: 'document' });
  const ids = current(state).pages.map((p) => p.id);
  state = run(state, { type: 'reorder-page', pageId: ids[0], toIndex: 2 });
  assert.deepEqual(current(state).pages.map((p) => p.id), [ids[1], ids[2], ids[0]]);
  assert.equal(run(state, { type: 'reorder-page', pageId: ids[0], toIndex: 2 }), state, 'same index is a no-op');

  const pageId = state.selectedPageId!;
  assert.equal(pageId, ids[0], 'dragged page stays selected');
  const pageOf = () => current(state).pages.find((p) => p.id === pageId)!;
  const blockCount = pageOf().blocks.length;
  const blockId = pageOf().blocks[0].id;
  state = run(state, { type: 'duplicate-block', pageId, blockId });
  assert.equal(pageOf().blocks.length, blockCount + 1);
  assert.equal(state.selectedBlockId, pageOf().blocks[1].id);
  const copyId = state.selectedBlockId!;

  state = run(state, { type: 'reorder-block', pageId, blockId: copyId, toIndex: 0 });
  assert.equal(pageOf().blocks[0].id, copyId);
  assert.equal(state.selectedBlockId, copyId, 'reorder keeps block selection');
  assert.equal(run(state, { type: 'reorder-block', pageId, blockId: copyId, toIndex: 0 }), state);

  state = run(state, { type: 'undo' }, { type: 'undo' });
  assert.equal(pageOf().blocks.length, blockCount, 'undo restores block list');
});


test('seeded block insertion and project variables flow through workspace history', () => {
  let state = run(createWorkspaceState('threejs'), { type: 'set-mode', mode: 'document' });
  const pageId = current(state).pages[0].id;
  const added = run(state, { type: 'add-page', kind: 'doc' });
  const blankId = added.selectedPageId!;
  assert.equal(current(added).pages.find((p) => p.id === blankId)!.blocks.length, 0, 'new page is blank');

  state = run(added, { type: 'add-block', pageId: blankId, blockType: 'formula', patch: { source: '√(a^2 + b^2)' } });
  const formula = current(state).pages.find((p) => p.id === blankId)!.blocks[0];
  assert.equal(formula.type, 'formula');
  assert.equal((formula as { source: string }).source, '√(a^2 + b^2)');
  assert.equal(state.selectedBlockId, formula.id);
  assert.match(state.history.label, /插入公式块/);

  state = run(state, { type: 'add-block', pageId: blankId, blockType: 'scene3d' });
  const sceneBlock = current(state).pages.find((p) => p.id === blankId)!.blocks[1];
  assert.equal(sceneBlock.type, 'scene3d');
  assert.match(state.history.label, /3D 演示/);

  state = run(state, { type: 'set-project-variable', name: 'a', value: 3 });
  state = run(state, { type: 'set-project-variable', name: 'b', value: 4 });
  assert.deepEqual(current(state).variables, { a: 3, b: 4 });
  assert.equal(run(state, { type: 'set-project-variable', name: '', value: 1 }), state);
  state = run(state, { type: 'undo' });
  assert.deepEqual(current(state).variables, { a: 3 });
  assert.equal(pageId.length > 0, true);
});
