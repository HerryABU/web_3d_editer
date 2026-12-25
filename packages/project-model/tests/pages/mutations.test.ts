import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultScene } from '@web3d/scene-model';
import {
  addPage, addTextBlock, coerceProject, createModePages, createProject, duplicatePage, moveBlock, movePage,
  removeBlock, removePage, updateBlock, updateLevelConfig, updatePage, nextId,
} from '../../src/index.ts';

test('nextId produces unique identifiers', () => {
  const ids = new Set(Array.from({ length: 200 }, () => nextId('p')));
  assert.equal(ids.size, 200);
});

test('addPage inserts after the requested page without mutating the original', () => {
  const pages = createModePages('project');
  const original = [...pages];
  const { pages: next, page } = addPage(pages, { kind: 'doc', title: '新页面', afterId: pages[0].id });
  assert.equal(next.length, pages.length + 1);
  assert.equal(next[1].id, page.id);
  assert.deepEqual(pages, original);
  assert.ok(page.blocks.length > 0);
});

test('addPage with level kind includes a default level config', () => {
  const { page } = addPage(createModePages('game'), { kind: 'level' });
  assert.ok(page.level);
  assert.equal(page.level?.goal, 'collect');
  assert.ok(page.title.startsWith('LEVEL'));
});

test('duplicatePage clones blocks with fresh ids and keeps level config', () => {
  const pages = createModePages('game');
  const { pages: next, page } = duplicatePage(pages, 'p_level_1');
  assert.ok(page);
  assert.equal(next.length, pages.length + 1);
  assert.equal(page!.title, 'LEVEL 01 · 收集能量 副本');
  const source = pages[0];
  assert.deepEqual(page!.level, source.level);
  const blockIds = new Set([...source.blocks, ...page!.blocks].map((b) => b.id));
  assert.equal(blockIds.size, source.blocks.length + page!.blocks.length);
});

test('movePage swaps neighbours and ignores out-of-range moves', () => {
  const pages = createModePages('document');
  const moved = movePage(pages, pages[0].id, 1);
  assert.equal(moved[0].id, pages[1].id);
  assert.equal(moved[1].id, pages[0].id);
  assert.equal(movePage(pages, pages[0].id, -1), pages);
  assert.equal(movePage(pages, pages[pages.length - 1].id, 1), pages);
});

test('removePage keeps at least one page', () => {
  const pages = createModePages('demo');
  assert.equal(removePage(pages, pages[0].id), pages);
  const docs = createModePages('document');
  assert.equal(removePage(docs, docs[1].id).length, docs.length - 1);
});

test('updatePage and updateLevelConfig patch targeted fields', () => {
  const pages = createModePages('game');
  const renamed = updatePage(pages, 'p_level_2', { title: '第二关', subtitle: '新副标题' });
  assert.equal(renamed[1].title, '第二关');
  assert.equal(renamed[1].subtitle, '新副标题');
  assert.equal(pages[1].title, 'LEVEL 02 · 抵达信标');

  const tuned = updateLevelConfig(pages, 'p_level_2', { playerSpeed: 9, targetCount: 0 });
  assert.equal(tuned[1].level?.playerSpeed, 9);
  assert.equal(tuned[1].level?.targetCount, 1, 'targetCount is clamped to at least 1');
  assert.equal(tuned[1].level?.goal, 'reach');
});

test('block editing: add, update, move, remove', () => {
  const pages = createModePages('document');
  const pageId = pages[0].id;
  const added = addTextBlock(pages, pageId, 'heading', pages[0].blocks[0].id);
  assert.ok(added.block);
  assert.equal(added.pages[0].blocks[1].id, added.block!.id);

  const updated = updateBlock(added.pages, pageId, added.block!.id, { text: '改过的标题', level: 3 });
  const heading = updated[0].blocks[1];
  assert.equal(heading.type, 'heading');
  assert.equal((heading as { text: string }).text, '改过的标题');

  const moved = moveBlock(updated, pageId, added.block!.id, -1);
  assert.equal(moved[0].blocks[0].id, added.block!.id);
  assert.deepEqual(moveBlock(moved, pageId, added.block!.id, -1), moved);

  const bullets = addTextBlock(pages, pageId, 'bullets');
  const withItems = updateBlock(bullets.pages, pageId, bullets.block!.id, { items: ['a', 'b', 'c'] });
  const target = withItems[0].blocks.find((b) => b.id === bullets.block!.id);
  assert.deepEqual((target as { items: string[] }).items, ['a', 'b', 'c']);

  const removed = removeBlock(withItems, pageId, bullets.block!.id);
  assert.equal(removed[0].blocks.some((b) => b.id === bullets.block!.id), false);
});

test('coerceProject accepts project files and legacy scene files, rejects garbage', () => {
  const project = createProject({ mode: 'demo', framework: 'vue', name: 'demo-x' });
  assert.deepEqual(coerceProject(project), project);
  const scene = createDefaultScene('threejs');
  const wrapped = coerceProject(scene, { framework: 'vue' });
  assert.ok(wrapped);
  assert.equal(wrapped!.mode, 'project');
  assert.equal(wrapped!.framework, 'vue');
  assert.equal(wrapped!.scene.engine, 'threejs');
  assert.equal(wrapped!.pages.length, 3);
  assert.equal(coerceProject({ nope: true }), null);
  assert.equal(coerceProject(null), null);
});
