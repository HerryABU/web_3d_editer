import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultScene } from '@web3d/scene-model';
import {
  GAME_GOAL_LABELS, PROJECT_MODE_CATALOG, UI_FRAMEWORK_CATALOG,
  createModePages, createProject, describeLevelGoal, withFramework, withMode, withName, withScene,
} from '../../src/index.ts';

test('mode catalog exposes four project modes', () => {
  assert.deepEqual(PROJECT_MODE_CATALOG.map((m) => m.id), ['project', 'demo', 'game', 'document']);
  assert.ok(PROJECT_MODE_CATALOG.every((m) => m.label && m.summary && m.pageNoun));
});

test('framework catalog offers Vue and React as recommended choices', () => {
  assert.deepEqual(UI_FRAMEWORK_CATALOG.map((f) => f.id).sort(), ['react', 'vue']);
  assert.ok(UI_FRAMEWORK_CATALOG.every((f) => f.recommended && f.version));
});

test('each mode builds a non-empty page preset with the right page kind', () => {
  const expected = { project: 'doc', demo: 'demo', game: 'level', document: 'slide' } as const;
  for (const mode of ['project', 'demo', 'game', 'document'] as const) {
    const pages = createModePages(mode);
    assert.ok(pages.length >= 1, `${mode} needs pages`);
    assert.ok(pages.every((p) => p.kind === expected[mode] && p.blocks.length > 0), `${mode} kind`);
  }
});

test('game preset is multi-level with collect / reach / survive goals', () => {
  const pages = createModePages('game');
  assert.equal(pages.length, 3);
  assert.deepEqual(pages.map((p) => p.level?.goal), ['collect', 'reach', 'survive']);
  assert.deepEqual(pages.map((p) => p.level?.targetCount), [6, 3, 30]);
  assert.ok(pages.every((p) => p.level && p.level.playerSpeed > 0 && p.level.spawnRadius > 0));
  assert.deepEqual(pages.map((p) => GAME_GOAL_LABELS[p.level!.goal]), ['收集能量', '抵达信标', '限时生存']);
  assert.equal(describeLevelGoal(pages[0].level!), '收集 6 个能量核心');
  assert.equal(describeLevelGoal(pages[2].level!), '在危险体中存活 30 秒');
});

test('document preset behaves like simple slides with text blocks', () => {
  const pages = createModePages('document');
  const types = new Set(pages.flatMap((p) => p.blocks.map((b) => b.type)));
  for (const type of ['paragraph', 'bullets', 'callout', 'stat', 'button']) assert.ok(types.has(type as never));
  assert.ok(pages.some((p) => p.blocks.some((b) => b.type === 'heading')));
});

test('createProject bundles scene, mode, framework and pages', () => {
  const project = createProject({ mode: 'game', framework: 'vue', name: 'my-game', engine: 'babylonjs' });
  assert.equal(project.schemaVersion, 1);
  assert.equal(project.mode, 'game');
  assert.equal(project.framework, 'vue');
  assert.equal(project.name, 'my-game');
  assert.equal(project.scene.engine, 'babylonjs');
  assert.equal(project.pages.length, 3);
});

test('withMode regenerates pages but keeps scene, name and framework', () => {
  const base = createProject({ mode: 'document', framework: 'vue', name: 'deck' });
  const switched = withMode(base, 'game');
  assert.equal(switched.mode, 'game');
  assert.equal(switched.name, 'deck');
  assert.equal(switched.framework, 'vue');
  assert.equal(switched.scene, base.scene);
  assert.equal(switched.pages[0].kind, 'level');
  assert.equal(withMode(base, 'document'), base);
});

test('withFramework / withName / withScene return immutable updates', () => {
  const base = createProject({ engine: 'threejs' });
  assert.equal(withFramework(base, 'react'), base);
  const vue = withFramework(base, 'vue');
  assert.equal(vue.framework, 'vue');
  assert.equal(base.framework, 'react');
  assert.equal(withName(base, 'renamed').name, 'renamed');
  const scene = createDefaultScene('babylonjs');
  assert.equal(withScene(base, scene).scene, scene);
});
