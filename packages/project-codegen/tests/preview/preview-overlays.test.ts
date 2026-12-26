import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { createProject, updatePage, updateBlock, addTextBlock, withEntryPage } from '@web3d/project-model';
import { bundleVirtualFiles } from '@web3d/preview-runtime';
import {
  GAME_PREVIEW_ENTRY, compileProject, gamePreviewEntrySource, renderDocumentPreviewHtml,
  renderGamePreviewOverlayHtml, renderPagesOverlayHtml, type LicenseTable,
} from '../../src/index.ts';
import licenseData from '../../../../licenses.json' with { type: 'json' };

const licenseTable = licenseData as unknown as LicenseTable;

function tsErrors(path: string, source: string): string[] {
  const out = ts.transpileModule(source, {
    fileName: path,
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  return (out.diagnostics || [])
    .filter((d) => d.category === ts.DiagnosticCategory.Error)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

function gameProject(options: Parameters<typeof createProject>[0] = {}) {
  const project = createProject({ mode: 'game', ...options });
  return withEntryPage(project, project.pages.find((page) => page.kind === 'level')!.id);
}

test('project overlay renders every page with nav controls and escaped user text', () => {
  let project = createProject({ mode: 'project', framework: 'vue', name: 'Orbit <Lab>' });
  const first = project.pages[0];
  project = { ...project, pages: updatePage(project.pages, first.id, { title: '<script>alert(1)</script>' }) };
  const html = renderPagesOverlayHtml(project);
  assert.match(html, /id="studio-overlay"/);
  assert.match(html, /data-nav="prev"/);
  assert.match(html, /data-nav="next"/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /&lt;\/script&gt;/, 'page title stays inside the overlay markup');
  assert.equal((html.match(/class="so-page"/g) || []).length, project.pages.length);
  assert.equal((html.match(/class="so-tabs"/g) || []).length, 1);
  assert.match(html, /Orbit &lt;Lab&gt;/);
});

test('demo overlay renders a single hero with action hint script and escaped blocks', () => {
  let project = createProject({ mode: 'demo', framework: 'react', name: 'Mini Demo' });
  const page = project.pages[0];
  const added = addTextBlock(project.pages, page.id, 'button');
  project = { ...project, pages: updateBlock(added.pages, page.id, added.block!.id, { label: '重播 <b>' }) };
  const html = renderPagesOverlayHtml(project);
  assert.match(html, /class="so-demo-hero"/);
  assert.match(html, /3D DEMO · REACT/);
  assert.match(html, /重播 &lt;b&gt;/);
  assert.doesNotMatch(html, /so-tabs/);
  assert.match(html, /data-role="hint"/);
});

test('document preview shares the escaped block renderer and keeps slide navigation', () => {
  let project = createProject({ mode: 'document', framework: 'vue', name: '季度汇报' });
  const page = project.pages[0];
  project = { ...project, pages: updateBlock(project.pages, page.id, page.blocks[0].id, { text: '正文 <img onerror=x>' }) };
  const html = renderDocumentPreviewHtml(project);
  assert.match(html, /正文 &lt;img onerror=x&gt;/);
  assert.match(html, /slide-dots/);
  assert.match(html, /preview-counter/);
});

test('game overlay lists all preset levels with goal, timer and reward', () => {
  const project = gameProject({ mode: 'game', framework: 'react', name: 'Arena <Quest>' });
  const html = renderGamePreviewOverlayHtml(project);
  assert.equal((html.match(/class="gv-card[^"]*" data-level="\d"/g) || []).length, 3);
  assert.match(html, /class="gv-start" data-level="0"/);
  assert.match(html, /LEVEL 01/);
  assert.match(html, /收集能量 · 收集 6 个能量核心/);
  assert.match(html, /抵达信标 · 依次抵达 3 座信标/);
  assert.match(html, /限时生存 · 在危险体中存活 30 秒/);
  assert.match(html, /id="gv-hud" hidden/);
  assert.match(html, /id="gv-result" hidden/);
  assert.match(html, /Arena &lt;Quest&gt;/);
  assert.match(html, /Three\.js 运行时/);
  assert.match(html, /class="gv-start" data-level="0"/);
  assert.match(html, /class="gv-entry">入口/);
});

test('game preview entry is valid TypeScript and matches the overlay element ids', () => {
  const source = gamePreviewEntrySource();
  assert.deepEqual(tsErrors(GAME_PREVIEW_ENTRY, source), []);
  const overlay = renderGamePreviewOverlayHtml(gameProject({ mode: 'game' }));
  for (const id of ['gv-levels', 'gv-hud', 'gv-result', 'gv-badge', 'gv-title', 'gv-goal-text', 'gv-progress', 'gv-time', 'gv-meter-fill', 'gv-result-title', 'gv-result-text', 'gv-next', 'gv-retry']) {
    assert.match(overlay, new RegExp(`id="${id}"`), `overlay missing #${id}`);
    assert.match(source, new RegExp(`'${id}'`), `entry missing #${id}`);
  }
  assert.match(source, /'render-canvas'/, 'entry expects the sandbox canvas id');
  assert.doesNotMatch(overlay, /render-canvas/, 'canvas is provided by buildPreviewHtml, not the overlay');
  assert.match(source, /if \(snapshot\.status === 'idle'\) return;/, 'idle frames must keep the level-select screen visible');
  assert.ok(
    source.indexOf("snapshot.status === 'idle'") < source.indexOf("show('hud')"),
    'idle guard must run before the HUD is shown',
  );
  assert.match(source, /import \{ createGame \} from '\.\/game\/runtime'/);
  assert.match(source, /game\.startLevel\(index\)/);
  assert.match(source, /action === 'exit'[\s\S]*?game\.stop\(\)/);
});

test('generated game project + preview entry bundle into browser JS with external engine import', async () => {
  const project = gameProject({ mode: 'game', framework: 'vue', name: 'bundle-arena', engine: 'threejs' });
  const compiled = await compileProject(project, licenseTable);
  const files = compiled.files
    .filter((file) => /^(src\/content\.ts|src\/game\/(core|runtime|entry)\.ts)$/.test(file.path))
    .map((file) => ({ path: file.path, content: file.content }));
  const result = await bundleVirtualFiles(
    [...files, { path: GAME_PREVIEW_ENTRY, content: gamePreviewEntrySource() }],
    GAME_PREVIEW_ENTRY,
  );
  assert.match(result.js, /function createGameCore/);
  assert.match(result.js, /from "three"/);
  assert.match(result.js, /gv-levels/);
  assert.doesNotMatch(result.js, /from ['"]\.\//);
  assert.deepEqual(result.inputs, [GAME_PREVIEW_ENTRY, 'src/content.ts', 'src/game/entry.ts', 'src/game/runtime.ts', 'src/game/core.ts']);

  const babylon = await compileProject(
    gameProject({ mode: 'game', framework: 'react', name: 'bundle-babylon', engine: 'babylonjs' }), licenseTable,
  );
  const babylonFiles = babylon.files
    .filter((file) => /^src\/(content|game\/(core|runtime|entry))\.ts$/.test(file.path))
    .map((file) => ({ path: file.path, content: file.content }));
  const bundle = await bundleVirtualFiles([...babylonFiles, { path: GAME_PREVIEW_ENTRY, content: gamePreviewEntrySource() }], GAME_PREVIEW_ENTRY);
  assert.match(bundle.js, /from "@babylonjs\/core"/);
  assert.doesNotMatch(bundle.js, /from "three"/);
});
