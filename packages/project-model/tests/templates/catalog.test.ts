import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROJECT_TEMPLATE_CATALOG, createProject, defaultTemplateForMode, findProjectTemplate, templatesForMode,
} from '../../src/index.ts';

test('template catalog covers all four modes with usable metadata', () => {
  const modes = new Set(PROJECT_TEMPLATE_CATALOG.map((item) => item.mode));
  assert.deepEqual([...modes].sort(), ['demo', 'document', 'game', 'project']);
  for (const template of PROJECT_TEMPLATE_CATALOG) {
    assert.ok(template.label && template.summary && template.icon && template.suggestedName, template.id);
    const pages = template.buildPages();
    assert.ok(pages.length >= 1, `${template.id} has pages`);
    assert.ok(pages.every((page) => page.title && page.blocks.length > 0), `${template.id} pages have content`);
    assert.equal(findProjectTemplate(template.id), template);
    assert.ok(templatesForMode(template.mode).includes(template));
    assert.equal(defaultTemplateForMode(template.mode), templatesForMode(template.mode)[0]);
  }
});

test('document templates ship distinct classroom and product-launch structures', () => {
  const teaching = findProjectTemplate('doc-teaching')!;
  const pages = teaching.buildPages();
  assert.equal(pages.length, 4);
  assert.match(pages[0].title, /课程/);
  assert.ok(pages.every((page) => page.kind === 'slide'));
  assert.ok(pages.some((page) => page.blocks.some((block) => block.type === 'callout' && block.tone === 'warn')));

  const pitch = findProjectTemplate('doc-pitch')!;
  const pitchPages = pitch.buildPages();
  assert.equal(pitchPages.length, 3);
  assert.equal(pitchPages[1].blocks.filter((block) => block.type === 'stat').length, 3);
  assert.match(pitchPages[2].title, /体验/);
});

test('game template keeps three levels with collect / reach / survive goals', () => {
  const template = findProjectTemplate('game-arena')!;
  const pages = template.buildPages();
  assert.equal(pages.length, 3);
  assert.deepEqual(pages.map((page) => page.kind), ['level', 'level', 'level']);
  assert.deepEqual(pages.map((page) => page.level?.goal), ['collect', 'reach', 'survive']);
});

test('createProject with templateId picks the template mode and independent page objects', () => {
  const project = createProject({ templateId: 'doc-teaching', framework: 'vue', engine: 'babylonjs' });
  assert.equal(project.mode, 'document');
  assert.equal(project.framework, 'vue');
  assert.equal(project.scene.engine, 'babylonjs');
  assert.equal(project.pages.length, 4);
  assert.equal(project.name, 'web3d-project');

  const other = createProject({ templateId: 'doc-teaching' });
  assert.notEqual(project.pages, other.pages);
  project.pages[0].title = '改过的标题';
  assert.notEqual(other.pages[0].title, '改过的标题');
  assert.equal(findProjectTemplate('doc-teaching')!.buildPages()[0].title, '课程主题：在这里填写');

  const game = createProject({ templateId: 'game-arena', name: 'Arena' });
  assert.equal(game.mode, 'game');
  assert.equal(game.name, 'Arena');
  assert.equal(game.pages.length, 3);
});

test('unknown template falls back to the plain mode preset', () => {
  const project = createProject({ templateId: 'missing', mode: 'demo' });
  assert.equal(project.mode, 'demo');
  assert.equal(project.pages.length, 1);
  assert.equal(project.pages[0].kind, 'demo');
});
