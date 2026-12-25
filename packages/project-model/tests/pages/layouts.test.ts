import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SLIDE_LAYOUT_CATALOG, applySlideLayout, blockSignature, buildSlideLayoutBlocks, canApplySlideLayout,
  createModePages, duplicateBlock, reorderBlock, reorderPage, slideLayoutOf,
} from '../../src/index.ts';

test('every slide layout declares wording and builds the signature slideLayoutOf detects', () => {
  assert.deepEqual(SLIDE_LAYOUT_CATALOG.map((item) => item.id), ['cover', 'bullets', 'stats', 'agenda', 'closing', 'blank']);
  assert.ok(SLIDE_LAYOUT_CATALOG.every((item) => item.label && item.summary));
  for (const layout of SLIDE_LAYOUT_CATALOG) {
    const blocks = buildSlideLayoutBlocks(layout.id);
    const page = { id: 'p_x', title: '标题', subtitle: '', kind: 'slide' as const, blocks };
    assert.equal(slideLayoutOf(page), layout.id, `${layout.id} should be detected`);
  }
});

test('buildSlideLayoutBlocks emits fresh ids on every call and blank yields no blocks', () => {
  const first = buildSlideLayoutBlocks('bullets');
  const second = buildSlideLayoutBlocks('bullets');
  assert.ok(first.length >= 3);
  assert.equal(first.length, second.length);
  assert.notEqual(first[0].id, second[0].id);
  assert.notEqual(first[1].id, second[1].id);
  assert.deepEqual(buildSlideLayoutBlocks('blank'), []);
  assert.equal(blockSignature(first), 'heading>bullets>callout');
});

test('applySlideLayout swaps only the targeted page blocks and keeps title/subtitle', () => {
  const pages = createModePages('document');
  const target = pages[1];
  const next = applySlideLayout(pages, target.id, 'stats');
  assert.equal(next[0], pages[0], 'untouched pages keep identity');
  assert.equal(next[1].title, target.title);
  assert.equal(next[1].subtitle, target.subtitle);
  assert.equal(slideLayoutOf(next[1]), 'stats');
  assert.equal(blockSignature(pages[1].blocks), blockSignature(target.blocks), 'original pages stay immutable');
  assert.notEqual(next[1].blocks[0].id, pages[1].blocks[0].id);

  const blank = applySlideLayout(next, target.id, 'blank');
  assert.deepEqual(blank[1].blocks, []);
  assert.equal(slideLayoutOf(blank[1]), 'blank');

  assert.equal(applySlideLayout(next, 'missing', 'cover'), next);
  assert.equal(applySlideLayout(next, target.id, 'custom'), next);
});

test('game level pages reject slide layouts and report custom', () => {
  const pages = createModePages('game');
  assert.equal(canApplySlideLayout(pages[0]), false);
  assert.equal(slideLayoutOf(pages[0]), 'custom');
  assert.equal(applySlideLayout(pages, pages[0].id, 'cover'), pages);
  assert.equal(canApplySlideLayout(createModePages('document')[0]), true);
});

test('existing preset pages with custom block mixes are reported as custom', () => {
  const pages = createModePages('document');
  assert.equal(slideLayoutOf(pages[0]), 'custom');
  assert.equal(slideLayoutOf(pages[1]), 'custom');
});

test('reorderPage moves a page to an arbitrary index and guards invalid targets', () => {
  const pages = createModePages('document');
  const ids = pages.map((page) => page.id);
  const moved = reorderPage(pages, ids[0], 2);
  assert.deepEqual(moved.map((page) => page.id), [ids[1], ids[2], ids[0]]);
  assert.deepEqual(pages.map((page) => page.id), ids, 'source array stays untouched');

  assert.equal(reorderPage(pages, ids[0], 0), pages);
  assert.equal(reorderPage(pages, 'missing', 1), pages);
  assert.deepEqual(reorderPage(pages, ids[0], 99).map((page) => page.id), [ids[1], ids[2], ids[0]], 'clamps target index');
  assert.equal(reorderPage(pages, ids[1], Number.NaN), pages);
});

test('reorderBlock moves blocks inside a page without touching other pages', () => {
  const pages = createModePages('document');
  const pageId = pages[1].id;
  const ids = pages[1].blocks.map((block) => block.id);
  const moved = reorderBlock(pages, pageId, ids[0], 3);
  assert.deepEqual(
    moved[1].blocks.map((block) => block.id),
    [ids[1], ids[2], ids[3], ids[0], ...ids.slice(4)],
  );
  assert.equal(moved[0], pages[0]);
  assert.equal(reorderBlock(pages, pageId, ids[0], 0), pages);
  assert.equal(reorderBlock(pages, pageId, 'missing', 1), pages);
  assert.equal(reorderBlock(pages, 'missing', ids[0], 1), pages);
});

test('duplicateBlock clones a block right after the source with a fresh id', () => {
  const pages = createModePages('document');
  const pageId = pages[1].id;
  const bullets = pages[1].blocks.find((block) => block.type === 'bullets')!;
  const copied = duplicateBlock(pages, pageId, bullets.id);
  assert.ok(copied.block);
  const order = copied.pages[1].blocks.map((block) => block.id);
  const at = order.indexOf(bullets.id);
  assert.equal(order[at + 1], copied.block!.id);
  assert.notEqual(copied.block!.id, bullets.id);
  assert.equal(copied.pages[1].blocks.length, pages[1].blocks.length + 1);
  assert.equal(copied.pages[0], pages[0]);
  if (copied.block!.type === 'bullets' && bullets.type === 'bullets') {
    copied.block!.items.push('仅副本');
    assert.notDeepEqual(copied.block!.items, bullets.items, 'items array is cloned');
  }
  assert.deepEqual(duplicateBlock(pages, pageId, 'missing'), { pages, block: null });
});
