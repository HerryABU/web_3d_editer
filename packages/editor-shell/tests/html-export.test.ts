import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addPage, addTextBlock, createBlankProject, withPages, type ProjectDocument,
} from '@web3d/project-model';
import {
  DEFAULT_HTML_EXPORT_CHOICE, HTML_TIER_LABELS, buildHtmlExportArchive,
  planHtmlExport, planHtmlExportLive, planPdfExport, prepareSceneStage, presetLabel, pptTransitionLabel,
  type SceneStageAdapters,
} from '../src/app/html-export.ts';

function singleText(): ProjectDocument {
  const project = createBlankProject({ mode: 'document', name: 'One Pager' });
  return withPages(project, addTextBlock(project.pages, project.pages[0].id, 'textbox', null).pages);
}

function singleScene(): ProjectDocument {
  const project = createBlankProject({ mode: 'document', name: 'Demo 3D' });
  return withPages(project, addTextBlock(project.pages, project.pages[0].id, 'scene3d', null).pages);
}

function deck(): ProjectDocument {
  const project = createBlankProject({ mode: 'document', name: 'My Deck' });
  const first = { ...project.pages[0], title: 'Intro' };
  let pages = [first];
  pages = addPage(pages, { kind: 'slide', title: 'Second' }).pages;
  pages = addPage(pages, { kind: 'slide', title: 'Third' }).pages;
  return withPages(project, addTextBlock(pages, first.id, 'heading', null, { text: 'Hello' }).pages);
}

test('auto tier and preset follow page count and scene3d blocks', () => {
  const one = planHtmlExport(singleText());
  assert.equal(one.kind, 'html');
  assert.equal(one.filename, 'one-pager.html');
  assert.equal(one.result.tier, 'interactive');
  assert.equal(one.result.preset, 'plain');
  assert.match(one.html ?? '', /pub-preset-plain/);
  assert.equal(HTML_TIER_LABELS.interactive, '交互式 HTML');

  const three = planHtmlExport(singleScene());
  assert.equal(three.result.tier, 'three');
  assert.equal(three.result.preset, 'plain');
  assert.equal(HTML_TIER_LABELS.three, '3D HTML');

  const multi = planHtmlExport(deck());
  assert.equal(multi.result.tier, 'multipage');
  assert.equal(multi.result.preset, 'ppt');
  assert.match(multi.html ?? '', /pub-preset-ppt/);
  assert.match(multi.html ?? '', /data-pub-next/);
  assert.equal(HTML_TIER_LABELS.multipage, '多页 HTML');
  assert.deepEqual(DEFAULT_HTML_EXPORT_CHOICE, { format: 'single-file', preset: 'auto', transition: 'slide', includeGgbScripts: true });
});

test('ppt transition choice flows into the exported single-file deck', () => {
  const fade = planHtmlExport(deck(), { format: 'single-file', preset: 'auto', transition: 'fade' });
  assert.equal(fade.result.transition, 'fade');
  assert.match(fade.html ?? '', /data-pub-transition="fade"/);
  assert.match(fade.html ?? '', /data-pub-overview-toggle/);
  assert.match(fade.html ?? '', /data-pub-present/);
  assert.equal(pptTransitionLabel('fade'), '淡入');

  const def = planHtmlExport(deck(), { format: 'single-file', preset: 'auto' });
  assert.equal(def.result.transition, 'slide');
  assert.match(def.html ?? '', /data-pub-transition="slide"/);

  const scroll = planHtmlExport(deck(), { format: 'single-file', preset: 'scroll', transition: 'zoom' });
  assert.equal(scroll.result.transition, undefined);
  assert.doesNotMatch(scroll.html ?? '', /data-pub-transition/);
});

test('explicit presets override the default for single-file exports', () => {
  const scroll = planHtmlExport(deck(), { format: 'single-file', preset: 'scroll' });
  assert.equal(scroll.result.preset, 'scroll');
  assert.match(scroll.html ?? '', /pub-preset-scroll/);
  assert.match(scroll.html ?? '', /scroll-snap-type/);
  assert.equal(presetLabel('scroll'), '滑动翻页');

  const plain = planHtmlExport(deck(), { format: 'single-file', preset: 'plain' });
  assert.equal(plain.result.preset, 'plain');
  assert.doesNotMatch(plain.html ?? '', /<script/);
  assert.equal(presetLabel('plain'), '静态长页');
});

test('multi-file exports plan a zip archive with page files and shared assets', () => {
  const plan = planHtmlExport(deck(), { format: 'multi-file', preset: 'auto' });
  assert.equal(plan.kind, 'zip');
  assert.equal(plan.filename, 'my-deck-html.zip');
  assert.equal(plan.archiveRoot, 'my-deck');
  assert.equal(plan.html, undefined);
  assert.deepEqual(plan.result.files.map((file) => file.path), [
    'index.html',
    'pages/02-second.html',
    'pages/03-third.html',
    'assets/style.css',
    'assets/publish.js',
  ]);
  const bytes = buildHtmlExportArchive(plan);
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const text = new TextDecoder().decode(bytes);
  assert.match(text, /my-deck\/index\.html/);
  assert.match(text, /my-deck\/pages\/02-second\.html/);
  assert.match(text, /my-deck\/assets\/style\.css/);
});

test('non-latin project names fall back to a stable slug', () => {
  const mixed = planHtmlExport(createBlankProject({ mode: 'document', name: '路演 <2026>' }));
  assert.equal(mixed.filename, '2026.html');
  const chineseOnly = createBlankProject({ mode: 'document', name: '路演' });
  assert.equal(planHtmlExport(chineseOnly).filename, 'web3d-html.html');
  assert.equal(planPdfExport(chineseOnly).filename, 'web3d-slides.pdf');
});

test('pdf plan uses the plain print source without scripts and implies desktop rendering', () => {
  const pdf = planPdfExport(deck());
  assert.equal(pdf.filename, 'my-deck.pdf');
  assert.equal(pdf.tier, 'multipage');
  assert.equal(pdf.pageCount, 3);
  assert.ok(pdf.sizeBytes > 1000);
  assert.doesNotMatch(pdf.html, /<script/);
  assert.match(pdf.html, /@media print/);
  assert.match(pdf.html, /break-after: page/);
  assert.equal((pdf.html.match(/<section class="pub-page"/g) || []).length, 3);
});

function sceneAdapters(overrides: Partial<SceneStageAdapters> = {}) {
  const calls = { transpile: 0, text: [] as string[], base64: [] as string[] };
  const vendor: Record<string, string> = {
    'three.mjs': 'export const THREE = 1;',
    'rapier.mjs': 'export default { init() {} };',
    'babylon.mjs': 'export const BABYLON = 1;',
    'havok.mjs': 'export default { init() {} };',
  };
  const adapters: SceneStageAdapters = {
    transpileScene: async (code) => { calls.transpile += 1; return `/*transpiled*/\n${code.length};`; },
    loadVendorText: async (name) => { calls.text.push(name); return vendor[name]; },
    loadVendorBase64: async (name) => { calls.base64.push(name); return 'V0FT'; },
    ...overrides,
  };
  return { calls, adapters };
}

test('live HTML export keeps the synchronous plan when there is no scene3d block', async () => {
  const project = singleText();
  const { adapters, calls } = sceneAdapters();
  assert.equal(await prepareSceneStage(project, adapters), null);
  const live = await planHtmlExportLive(project, DEFAULT_HTML_EXPORT_CHOICE, adapters);
  const sync = planHtmlExport(project, DEFAULT_HTML_EXPORT_CHOICE);
  assert.deepEqual(live, sync);
  assert.equal(live.result.liveScene, false);
  assert.equal(calls.transpile, 0);
  assert.deepEqual(calls.text, []);
});

test('prepareSceneStage compiles the scene and loads the vendor runtime for three + physics', async () => {
  const { adapters, calls } = sceneAdapters();
  const stage = await prepareSceneStage(singleScene(), adapters);
  assert.ok(stage);
  assert.equal(calls.transpile, 1);
  assert.deepEqual(calls.text, ['three.mjs', 'rapier.mjs']);
  assert.deepEqual(calls.base64, []);
  assert.match(stage.sceneStage.code, /^\/\*transpiled\*\//);
  assert.deepEqual(Object.keys(stage.vendor), ['three.mjs', 'rapier.mjs']);
  assert.equal(stage.vendor['three.mjs'], 'export const THREE = 1;');
});

test('live single-file export embeds a real WebGL stage with inline vendor runtime', async () => {
  const { adapters } = sceneAdapters();
  const plan = await planHtmlExportLive(singleScene(), { format: 'single-file', preset: 'auto' }, adapters);
  assert.equal(plan.kind, 'html');
  assert.equal(plan.filename, 'demo-3d.html');
  assert.equal(plan.result.tier, 'three');
  assert.equal(plan.result.liveScene, true);
  const html = plan.html ?? '';
  assert.match(html, /data-scene-stage/);
  assert.match(html, /<iframe class="blk-scene3d-frame"/);
  assert.match(html, /data-pub-vendor="three\.mjs"/);
  assert.match(html, /data-pub-vendor="rapier\.mjs"/);
  assert.match(html, /data-pub-scene/);
  assert.match(html, /IntersectionObserver/);
  const config = JSON.parse(html.match(/<script type="application\/json" data-pub-scene>([\s\S]*?)<\/script>/)![1]);
  assert.equal(config.mode, 'inline');
  assert.equal(config.base, './');
  assert.match(config.code, /transpiled/);
  assert.match(html, /已|three/);
});

test('live multi-file export ships vendor files and assets/scene.js in the archive', async () => {
  const { adapters } = sceneAdapters();
  const plan = await planHtmlExportLive(singleScene(), { format: 'multi-file', preset: 'auto' }, adapters);
  assert.equal(plan.kind, 'zip');
  assert.equal(plan.filename, 'demo-3d-html.zip');
  assert.equal(plan.archiveRoot, 'demo-3d');
  assert.equal(plan.result.liveScene, true);
  const paths = plan.result.files.map((file) => file.path);
  assert.deepEqual(paths, ['index.html', 'assets/style.css', 'assets/publish.js', 'assets/scene.js', 'vendor/three.mjs', 'vendor/rapier.mjs']);
  const index = plan.result.files[0].content;
  assert.match(index, /data-scene-stage/);
  assert.match(index, /src="\.\/assets\/scene\.js"/);
  const config = JSON.parse(index.match(/<script type="application\/json" data-pub-scene>([\s\S]*?)<\/script>/)![1]);
  assert.equal(config.mode, 'files');
  assert.equal(config.base, './');
  const archive = buildHtmlExportArchive(plan);
  assert.equal(archive[0], 0x50);
  assert.match(new TextDecoder().decode(archive), /demo-3d\/vendor\/three\.mjs/);
});

test('babylon physics inlines havok wasm as a data URL and requests havok vendor assets', async () => {
  const base = createBlankProject({ mode: 'demo', name: 'Babylon 3D', engine: 'babylonjs' });
  const project = withPages(base, addTextBlock(base.pages, base.pages[0].id, 'scene3d', null).pages);
  const { calls, adapters } = sceneAdapters({
    transpileScene: async () => "const wasm = './vendor/havok.wasm';",
  });
  const stage = await prepareSceneStage(project, adapters);
  assert.ok(stage);
  assert.deepEqual(calls.text, ['babylon.mjs', 'havok.mjs']);
  assert.deepEqual(calls.base64, ['havok.wasm']);
  assert.match(stage.sceneStage.code, /data:application\/wasm;base64,V0FT/);
  assert.doesNotMatch(stage.sceneStage.code, /\.\/vendor\/havok\.wasm/);
});
