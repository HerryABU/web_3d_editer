import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPage, addTextBlock, createBlankProject, withPages,
  type ProjectDocument,
} from '@web3d/project-model';
import {
  HTML_PPT_TRANSITIONS, MULTI_FILE_SCRIPT, PPT_SCRIPT, PRESENTATION_CSS, SCROLL_SCRIPT,
  publishHtml, resolvePptTransition,
} from '../../src/index.ts';

function deck(): ProjectDocument {
  const project = createBlankProject({ mode: 'document', name: '放映 <2026>' });
  const first = { ...project.pages[0], title: '开场 <b>标题</b>', subtitle: '演示' };
  let pages = [first];
  pages = addPage(pages, { kind: 'slide', title: '第二页' }).pages;
  pages = addPage(pages, { kind: 'slide', title: '第三页' }).pages;
  return withPages(project, addTextBlock(pages, first.id, 'heading', null, { text: '要点' }).pages);
}

test('ppt preset ships presentation chrome: progress, fullscreen, overview, help and blank layers', () => {
  const result = publishHtml(deck());
  assert.equal(result.preset, 'ppt');
  assert.equal(result.transition, 'slide');
  const html = result.files[0].content;

  // 进度条（静态初值 = 第 1 页：1/3 = 33.33%）与读屏播报区
  assert.match(html, /<div class="pub-progress" aria-hidden="true"><i data-pub-progress style="width:33\.33%"><\/i><\/div>/);
  assert.match(html, /data-pub-live aria-live="polite"/);

  // 控制条：翻页 + 总览 + 放映 + 快捷键
  assert.match(html, /data-pub-overview-toggle aria-expanded="false"/);
  assert.match(html, /data-pub-present aria-pressed="false"/);
  assert.match(html, /data-pub-help-toggle aria-expanded="false"/);
  assert.match(html, /class="pub-controls-sep"/);

  // 浮层：黑屏层、快捷键说明（含各快捷键说明且用户标题不落进帮助）
  assert.match(html, /<div class="pub-blank" data-pub-blank hidden aria-hidden="true"><\/div>/);
  assert.match(html, /<div class="pub-help" data-pub-help hidden role="dialog" aria-modal="true" aria-label="放映快捷键">/);
  assert.match(html, /<kbd>O<\/kbd>/);
  assert.match(html, /<kbd>F5<\/kbd>/);
  assert.match(html, /data-pub-help-close>知道了<\/button>/);
  assert.equal((html.match(/class="pub-help" data-pub-help/g) || []).length, 1);

  // 每页标题已转义，且作为 data-title 供总览与读屏播报使用
  assert.match(html, /data-title="开场 &lt;b&gt;标题&lt;\/b&gt;"/);
  assert.doesNotMatch(html, /<b>标题<\/b>/);

  // 内置脚本关键能力标记（真实行为在 Chromium e2e 中验证）
  assert.match(PPT_SCRIPT, /requestFullscreen/);
  assert.match(PPT_SCRIPT, /fullscreenchange/);
  assert.match(PPT_SCRIPT, /data-pub-overview-card/);
  assert.match(PPT_SCRIPT, /data-pub-enter/);
  assert.match(PPT_SCRIPT, /replaceState/);
  assert.match(PPT_SCRIPT, /addEventListener\('wheel'/);
  assert.match(PPT_SCRIPT, /data-pub-blank/);
  assert.doesNotMatch(PPT_SCRIPT, /<\/script/i);
});

test('published HTML ships a page jump control for ppt, scroll and multi-file exports', () => {
  const ppt = publishHtml(deck()).files[0].content;
  assert.match(ppt, /<select data-pub-jump aria-label="跳转到指定页">/);
  assert.match(ppt, /<option value="0" selected>01 · 开场 &lt;b&gt;标题&lt;\/b&gt;<\/option>/);
  assert.match(ppt, /<option value="2">03 · 第三页<\/option>/);
  assert.match(PPT_SCRIPT, /jumpSelect\.addEventListener\('change'/);
  assert.match(PPT_SCRIPT, /jumpSelect\.value = String\(index\)/);

  const scroll = publishHtml(deck(), { preset: 'scroll' }).files[0].content;
  assert.match(scroll, /<select data-pub-jump aria-label="跳转到指定页">/);
  assert.match(SCROLL_SCRIPT, /jump\.addEventListener\('change'/);

  const multi = publishHtml(deck(), { format: 'multi-file' });
  const second = multi.files.find((file) => file.path === multi.files[1].path)!.content;
  assert.match(second, /<select data-pub-jump-link aria-label="跳转到指定页">/);
  assert.match(second, /<option value="\.\.\/index\.html">01 · 开场/);
  assert.match(second, /<option value="02-page\.html" selected>/);
  assert.match(second, /<option value="03-page\.html">/);
  assert.match(multi.files.find((file) => file.path === 'assets/publish.js')!.content, /data-pub-jump-link/);
});

test('presentation styles cover transitions, overview, help, blank and print-all-slides', () => {
  assert.match(PRESENTATION_CSS, /@keyframes pub-in-next/);
  assert.match(PRESENTATION_CSS, /@keyframes pub-in-prev/);
  assert.match(PRESENTATION_CSS, /@keyframes pub-in-fade/);
  assert.match(PRESENTATION_CSS, /@keyframes pub-in-zoom/);
  assert.match(PRESENTATION_CSS, /prefers-reduced-motion: reduce/);
  assert.match(PRESENTATION_CSS, /body\.pub-presenting\.pub-idle \.pub-controls \{ opacity: 0;/);
  assert.match(PRESENTATION_CSS, /body\.pub-export \.pub-page\[hidden\] \{ display: flex !important; \}/);
  assert.match(PRESENTATION_CSS, /\.pub-overview-grid \{ display: grid;/);
  assert.match(PRESENTATION_CSS, /transform: scale\(0\.25\)/);

  const html = publishHtml(deck()).files[0].content;
  assert.match(html, /@media print\s*\{/);
  assert.match(html, /body\.pub-export \.pub-page\[hidden\]/);
});

test('transition option is validated and reflected on the body tag', () => {
  const fade = publishHtml(deck(), { transition: 'fade' });
  assert.equal(fade.transition, 'fade');
  assert.match(fade.files[0].content, /body class="pub-export pub-preset-ppt pub-transition-fade" data-pub-transition="fade"/);
  assert.equal(resolvePptTransition('zoom'), 'zoom');
  assert.equal(resolvePptTransition('none'), 'none');
  assert.equal(resolvePptTransition('bogus'), 'slide');
  assert.equal(resolvePptTransition(undefined), 'slide');
  assert.deepEqual(HTML_PPT_TRANSITIONS.map((item) => item.id), ['slide', 'fade', 'zoom', 'none']);

  // scroll / plain 预设与单页项目不输出转场属性
  const scroll = publishHtml(deck(), { preset: 'scroll', transition: 'fade' });
  assert.equal(scroll.transition, undefined);
  assert.doesNotMatch(scroll.files[0].content, /data-pub-transition/);
  assert.doesNotMatch(scroll.files[0].content, /data-pub-overview-toggle/);
  assert.match(scroll.files[0].content, /data-pub-prev/);

  const single = createBlankProject({ mode: 'document', name: '一页' });
  const plain = publishHtml(single, { preset: 'plain', transition: 'zoom' });
  assert.equal(plain.transition, undefined);
  assert.doesNotMatch(plain.files[0].content, /data-pub-transition/);
  assert.doesNotMatch(plain.files[0].content, /data-pub-progress/);
  assert.doesNotMatch(plain.files[0].content, /<script/);
});

test('multi-file pages are presentation-ready slides with progress, fullscreen control and link nav', () => {
  const result = publishHtml(deck(), { format: 'multi-file' });
  assert.equal(result.transition, undefined);
  const paths = result.files.map((file) => file.path);
  const second = result.files.find((file) => file.path === paths[1])!.content;
  assert.match(second, /data-pub-fullscreen aria-pressed="false"/);
  assert.match(second, /data-pub-progress style="width:66\.67%"/);
  assert.match(second, /data-pub-nav="prev"/);
  assert.match(second, /data-pub-nav="next"/);
  assert.doesNotMatch(second, /data-pub-overview-toggle/);

  const script = result.files.find((file) => file.path === 'assets/publish.js')!.content;
  assert.equal(script, MULTI_FILE_SCRIPT);
  assert.match(script, /requestFullscreen/);
  assert.match(script, /data-pub-fullscreen/);
  assert.match(script, /event\.key === 'f'/);
  assert.doesNotMatch(script, /<\/script/i);
});

test('overview clones replace live 3D stages with a placeholder instead of duplicating iframes', () => {
  const project = createBlankProject({ mode: 'demo', name: '3D 放映' });
  let pages = [project.pages[0]];
  pages = addPage(pages, { kind: 'slide', title: '第二页' }).pages;
  const withScene = addTextBlock(pages, pages[0].id, 'scene3d', null, { title: '轨道' });
  const deckWithScene = withPages(project, withScene.pages);
  const html = publishHtml(deckWithScene, {
    sceneStage: { code: 'export default 1;' },
    vendor: { 'three.mjs': 'export const THREE = 1;', 'rapier.mjs': 'export default {};' },
  }).files[0].content;
  // 单文件正文里只有一块真实舞台占位 iframe，总览在运行时按需克隆并替换
  assert.equal((html.match(/<iframe/g) || []).length, 1);
  assert.match(PPT_SCRIPT, /blk-scene3d-live/);
  assert.match(PPT_SCRIPT, /pub-overview-scene/);
  assert.match(PPT_SCRIPT, /3D 演示 · 放映时渲染/);
});
