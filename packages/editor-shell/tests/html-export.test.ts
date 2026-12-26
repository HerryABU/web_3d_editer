import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addPage, addTextBlock, createBlankProject, withPages, type ProjectDocument,
} from '@web3d/project-model';
import {
  DEFAULT_HTML_EXPORT_CHOICE, HTML_TIER_LABELS, buildHtmlExportArchive,
  planHtmlExport, planPdfExport, presetLabel,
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
  assert.deepEqual(DEFAULT_HTML_EXPORT_CHOICE, { format: 'single-file', preset: 'auto' });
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
