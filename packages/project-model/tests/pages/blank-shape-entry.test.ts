import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCK_CATALOG, addPage, addTextBlock, coerceProject, createBlankProject, createBlock, createModePages,
  createProject, resolveEntryPageId, withEntryPage, withMode, type ShapeBlock,
} from '../../src/index.ts';

test('createBlankProject starts every mode with a single blank page', () => {
  for (const mode of ['project', 'demo', 'game', 'document'] as const) {
    const project = createBlankProject({ mode, framework: 'react', name: 'blank-home' });
    assert.equal(project.pages.length, 1);
    assert.equal(project.pages[0].blocks.length, 0);
    assert.equal(project.pages[0].subtitle, '');
    assert.equal(project.entryPageId, undefined);
    if (mode === 'game') {
      assert.equal(project.pages[0].kind, 'level');
      assert.ok(project.pages[0].level);
      assert.equal(project.pages[0].title, 'LEVEL 01');
    } else {
      assert.equal(project.pages[0].title, '空白页面');
    }
  }
});

test('withMode rebuilds pages as a single blank page and clears the old game entry', () => {
  const base = createProject({ mode: 'game', framework: 'vue', name: 'deck' });
  const entry = withEntryPage(base, base.pages[0].id);
  assert.equal(resolveEntryPageId(entry), base.pages[0].id);
  const doc = withMode(entry, 'document');
  assert.equal(doc.pages.length, 1);
  assert.equal(doc.pages[0].kind, 'slide');
  assert.deepEqual(doc.pages[0].blocks, []);
  assert.equal(doc.entryPageId, undefined);
  assert.equal(withMode(base, 'game'), base);
});

test('shape bar block: catalog, defaults, seeded insertion and update', () => {
  assert.ok(BLOCK_CATALOG.some((item) => item.type === 'shape' && item.label === '图形条'));
  const base = createBlock('shape', 'b_shape') as ShapeBlock;
  assert.deepEqual(base, {
    id: 'b_shape', type: 'shape', shape: 'bar', tone: 'accent', label: '', width: 100, height: 8, align: 'left',
  });
  const pages = createBlankProject({ mode: 'document' }).pages;
  const pageId = pages[0].id;
  const added = addTextBlock(pages, pageId, 'shape', null, {
    shape: 'pill', tone: 'success', label: '核心结论', width: 72, height: 38, align: 'center',
  } as Partial<ShapeBlock>);
  const shape = added.block as ShapeBlock;
  assert.equal(shape.shape, 'pill');
  assert.equal(shape.label, '核心结论');
  assert.equal(shape.width, 72);
  assert.deepEqual(added.pages[0].blocks.map((block) => block.type), ['shape']);
  const next = addPage(added.pages, { kind: 'slide' });
  assert.equal(next.page.blocks.length, 0, 'pages added later also start blank');
});

test('game entry page must be a level page and is sanitized on load', () => {
  const doc = createBlankProject({ mode: 'document' });
  assert.equal(withEntryPage(doc, doc.pages[0].id), doc, 'non-level pages cannot be the game entry');
  const game = createProject({ mode: 'game', framework: 'react', name: 'entry-test' });
  const levelId = game.pages[1].id;
  const withEntry = withEntryPage(game, levelId);
  assert.equal(withEntry.entryPageId, levelId);
  assert.equal(withEntryPage(withEntry, levelId), withEntry);
  assert.equal(withEntryPage(withEntry, 'missing'), withEntry, 'unknown page is ignored');
  assert.equal(resolveEntryPageId(withEntry), levelId);
  assert.equal(resolveEntryPageId(game), null);
  assert.equal(withEntryPage(withEntry, null).entryPageId, undefined);
  assert.equal(coerceProject(withEntry)?.entryPageId, levelId);
  assert.equal(coerceProject({ ...withEntry, entryPageId: 'bogus' })?.entryPageId, undefined);
  const docPage = { ...withEntry.pages[0], kind: 'doc' as const };
  assert.equal(coerceProject({ ...withEntry, pages: [docPage, ...withEntry.pages.slice(1)], entryPageId: docPage.id })?.entryPageId, undefined, 'level pages only');
  assert.equal(createModePages('game').length, 3, 'preset content remains available for templates');
});
