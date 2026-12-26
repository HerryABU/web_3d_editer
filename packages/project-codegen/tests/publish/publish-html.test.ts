import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPage, addTextBlock, createBlankProject, createProject, withPages,
  type ProjectDocument,
} from '@web3d/project-model';
import {
  HTML_LOGIC_PRESETS, PPT_SCRIPT, SCROLL_SCRIPT, MULTI_FILE_SCRIPT,
  publishHtml, publishPageFilename, publishPageThumbnailSource, publishPdfSource, resolveHtmlPublishTier,
} from '../../src/index.ts';

function slideDeck(): ProjectDocument {
  const project = createBlankProject({ mode: 'document', name: '路演 <2026>' });
  const first = { ...project.pages[0], title: '第一页 <script>alert(1)</script>', subtitle: '开场' };
  let pages = [first];
  pages = addPage(pages, { kind: 'slide', title: 'Second Slide' }).pages;
  pages = addPage(pages, { kind: 'slide', title: '第三页' }).pages;
  const added = addTextBlock(pages, first.id, 'heading', null, { text: '季度回顾' });
  return withPages(project, added.pages);
}

test('tier detection follows page count and scene3d blocks', () => {
  const single = createBlankProject({ mode: 'document', name: '单页' });
  assert.equal(resolveHtmlPublishTier(single), 'interactive');

  const withScene = addTextBlock(single.pages, single.pages[0].id, 'scene3d', null, { title: '轨道演示' });
  assert.equal(resolveHtmlPublishTier(withPages(single, withScene.pages)), 'three');

  const deck = slideDeck();
  assert.equal(deck.pages.length, 3);
  assert.equal(resolveHtmlPublishTier(deck), 'multipage');
});

test('publish presets catalog exposes ppt, scroll and plain modes', () => {
  assert.deepEqual(HTML_LOGIC_PRESETS.map((preset) => preset.id), ['ppt', 'scroll', 'plain']);
});

test('single-file ppt preset renders every page, nav controls and escapes user text', () => {
  const result = publishHtml(slideDeck());
  assert.equal(result.tier, 'multipage');
  assert.equal(result.format, 'single-file');
  assert.equal(result.preset, 'ppt');
  assert.equal(result.entry, 'index.html');
  assert.equal(result.files.length, 1);
  assert.equal(result.pageCount, 3);
  const html = result.files[0].content;
  assert.match(html, /body class="pub-export pub-preset-ppt pub-transition-slide" data-pub-transition="slide"/);
  assert.equal((html.match(/<section class="pub-page"/g) || []).length, 3);
  assert.equal((html.match(/ class="pub-page"[^>]* hidden>/g) || []).length, 2);
  assert.match(html, /data-pub-prev/);
  assert.match(html, /data-pub-next/);
  assert.equal((html.match(/data-pub-dot="/g) || []).length, 3);
  assert.match(html, /<h1 class="pub-title">第一页 &lt;script&gt;alert\(1\)&lt;\/script&gt;<\/h1>/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.match(html, /<h2 class="blk-heading level-\d">季度回顾<\/h2>/);
  assert.match(html, /addEventListener\('keydown'/);
  assert.match(html, /touchstart/);
  assert.match(html, /scroll-snap-type: y mandatory/);
  assert.equal(result.totalBytes, new TextEncoder().encode(html).length);
});

test('scroll preset keeps all pages visible in a snap scroller', () => {
  const html = publishHtml(slideDeck(), { preset: 'scroll' }).files[0].content;
  assert.match(html, /body class="pub-export pub-preset-scroll"/);
  assert.equal((html.match(/ class="pub-page"[^>]* hidden>/g) || []).length, 0);
  assert.match(html, /scrollIntoView/);
  assert.doesNotMatch(html, /page\.hidden = /);
});

test('plain preset emits no scripts or controls for a single interactive page', () => {
  const project = createBlankProject({ mode: 'document', name: '单页' });
  const block = addTextBlock(project.pages, project.pages[0].id, 'paragraph', null, { text: '正文内容' });
  const result = publishHtml(withPages(project, block.pages));
  assert.equal(result.tier, 'interactive');
  assert.equal(result.preset, 'plain');
  const html = result.files[0].content;
  assert.match(html, /<p class="blk-paragraph">正文内容<\/p>/);
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(html, /data-pub-prev/);
  assert.doesNotMatch(html, /class="pub-controls"/);
});

test('single page with a scene3d block is published as the three tier', () => {
  const project = createBlankProject({ mode: 'demo', name: '3D 展示' });
  const scene = addTextBlock(project.pages, project.pages[0].id, 'scene3d', null, { title: '空间轨道' });
  const result = publishHtml(withPages(project, scene.pages));
  assert.equal(result.tier, 'three');
  const html = result.files[0].content;
  assert.match(html, /blk-scene3d/);
  assert.match(html, /tier=three/);
});

test('multi-file publish links standalone pages and shares assets', () => {
  const deck = slideDeck();
  const result = publishHtml(deck, { format: 'multi-file' });
  assert.equal(result.entry, 'index.html');
  const paths = result.files.map((file) => file.path);
  assert.equal(paths[0], 'index.html');
  assert.ok(paths.includes('assets/style.css'));
  assert.ok(paths.includes('assets/publish.js'));
  assert.equal(paths.filter((path) => path.startsWith('pages/')).length, 2);
  assert.equal(paths[1], `pages/${publishPageFilename(deck.pages[1], 1)}`);
  assert.match(paths[1], /^pages\/02-second-slide\.html$/);

  const index = result.files[0].content;
  assert.match(index, /href="\.\/assets\/style\.css"/);
  assert.match(index, /src="\.\/assets\/publish\.js"/);
  assert.match(index, new RegExp(`data-pub-nav="next" href="pages/${publishPageFilename(deck.pages[1], 1)}"`));
  assert.match(index, /is-disabled" data-pub-nav="prev"/);
  assert.doesNotMatch(index, /<style>/);

  const second = result.files.find((file) => file.path === paths[1])!.content;
  assert.match(second, /href="\.\.\/assets\/style\.css"/);
  assert.match(second, /data-pub-nav="prev" href="\.\.\/index\.html"/);

  const last = result.files.find((file) => file.path === paths[2])!.content;
  assert.match(last, /is-disabled" data-pub-nav="next"/);
});

test('legacy template projects remain publishable', () => {
  const project = createProject({ mode: 'document', name: '模板项目' });
  const result = publishHtml(project, { format: 'multi-file' });
  assert.ok(result.pageCount >= 1);
  assert.equal(result.tier, project.pages.length > 1 ? 'multipage' : 'interactive');
  assert.match(result.files[0].content, /<!doctype html>/);
});

test('injected browser scripts parse as javascript', () => {
  assert.doesNotThrow(() => new Function(PPT_SCRIPT));
  assert.doesNotThrow(() => new Function(SCROLL_SCRIPT));
  assert.doesNotThrow(() => new Function(MULTI_FILE_SCRIPT));
});

test('pdf source flattens every page with print pagination and no scripts', () => {
  const html = publishPdfSource(slideDeck());
  assert.match(html, /body class="pub-export pub-preset-plain"/);
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(html, /<nav class="pub-controls"/);
  assert.doesNotMatch(html, /data-index="\d+"[^>]*\bhidden\b/);
  assert.equal((html.match(/<section class="pub-page"/g) || []).length, 3);
  assert.match(html, /@media print\s*\{/);
  assert.match(html, /break-after: page/);
  assert.match(html, /<title>路演 &lt;2026&gt;<\/title>/);
  assert.match(html, /季度回顾/);
});

test('page thumbnail source renders one escaped page without scripts or controls', () => {
  const deck = slideDeck();
  const html = publishPageThumbnailSource(deck, 0);
  assert.match(html, /<section class="pub-page"[^>]*data-index="0"/);
  assert.equal((html.match(/<section class="pub-page"/g) || []).length, 1);
  assert.match(html, /第一页 &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /季度回顾/);
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(html, /data-pub-prev/);
  assert.doesNotMatch(html, /data-publish-page[^>]*\bhidden\b/);
  assert.match(html, /height: 100vh/);
  assert.match(html, /<title>第一页 &lt;script&gt;alert\(1\)&lt;\/script&gt; · 路演 &lt;2026&gt;<\/title>/);

  const second = publishPageThumbnailSource(deck, 1);
  assert.match(second, /SLIDE 02/);
  assert.doesNotMatch(second, /季度回顾/);
  assert.throws(() => publishPageThumbnailSource(deck, 9), /页面索引越界/);
});
