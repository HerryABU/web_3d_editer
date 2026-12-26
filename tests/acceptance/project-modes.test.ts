import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPreviewHtml, bundleVirtualFiles } from '@web3d/preview-runtime';
import {
  GAME_PREVIEW_ENTRY, buildZip, compileProject, gamePreviewEntrySource, renderDocumentPreviewHtml,
  renderGamePreviewOverlayHtml, renderPagesOverlayHtml,
  type LicenseTable,
} from '@web3d/project-codegen';
import type { ProjectMode, UiFramework } from '@web3d/project-model';
import { createWorkspaceState, workspaceReducer, type WorkspaceAction } from '../../packages/editor-shell/src/app/workspace-state.ts';
import licenseData from '../../licenses.json' with { type: 'json' };

const licenseTable = licenseData as unknown as LicenseTable;
const MODES: ProjectMode[] = ['project', 'demo', 'game', 'document'];
const FRAMEWORKS: UiFramework[] = ['react', 'vue'];

function run(actions: WorkspaceAction[]) {
  let state = createWorkspaceState('threejs');
  for (const action of actions) state = workspaceReducer(state, action);
  return state;
}

function previewInputs(project: Parameters<typeof compileProject>[0]) {
  if (project.mode === 'document') {
    return { html: renderDocumentPreviewHtml(project), overlay: 'document-preview' };
  }
  if (project.mode === 'game') {
    return { html: renderGamePreviewOverlayHtml(project), overlay: 'game-levels' };
  }
  return { html: renderPagesOverlayHtml(project), overlay: project.mode === 'project' ? 'project-pager' : 'demo-hero' };
}

test('all four modes × both frameworks generate deterministic standalone projects and ZIP archives', async () => {
  for (const mode of MODES) {
    for (const framework of FRAMEWORKS) {
      let state = createWorkspaceState('threejs', { mode, framework });
      if (mode === 'game') {
        state = workspaceReducer(state, { type: 'set-game-entry', pageId: state.history.present.pages[0].id });
      }
      const project = state.history.present;
      const result = await compileProject(project, licenseTable);

      const paths = result.files.map((file) => file.path);
      const expectedEntry = framework === 'react' ? 'src/main.tsx' : 'src/main.ts';
      assert.equal(result.entry, expectedEntry, `${mode}/${framework} entry`);
      assert.ok(paths.includes(expectedEntry));
      assert.ok(paths.includes('package.json') && paths.includes('licenses.json') && paths.includes('vite.config.ts'));
      if (mode === 'game') {
        assert.ok(paths.includes('src/game/core.ts') && paths.includes('src/game/runtime.ts') && paths.includes('src/game/entry.ts'));
        assert.equal(paths.includes('src/scene.ts'), false);
        assert.equal(result.entryPageId, project.pages[0].id);
        assert.ok(result.files.length >= 12, 'game projects are emitted as multiple files');
      } else if (mode === 'project' || mode === 'demo') {
        assert.ok(paths.includes('src/scene.ts'), `${mode}/${framework} needs scene`);
      } else {
        assert.equal(paths.includes('src/scene.ts'), false, 'document mode is pure UI');
      }
      if (framework === 'vue') {
        assert.ok(paths.includes('src/App.vue'));
        assert.equal('vue' in result.dependencies, true);
        assert.equal('react' in result.dependencies, false);
      } else {
        assert.ok(paths.includes('src/App.tsx'));
        assert.equal('react' in result.dependencies, true);
        assert.equal('vue' in result.dependencies, false);
      }
      if (mode === 'game') {
        assert.equal('@dimforge/rapier3d-compat' in result.dependencies, false, 'game does not pull physics');
        assert.equal('three' in result.dependencies, true);
      }

      const zipFiles = result.files.map((file) => ({ path: `${result.slug}/${file.path}`, content: file.content }));
      const first = buildZip(zipFiles);
      const second = buildZip(zipFiles);
      assert.deepEqual(first, second, `${mode}/${framework} ZIP must be deterministic`);
      assert.equal(new TextDecoder().decode(first.slice(0, 4)), 'PK\u0003\u0004');
      const zipText = new TextDecoder().decode(first);
      assert.ok(zipText.includes(`${result.slug}/package.json`));
      assert.ok(zipText.includes(`${result.slug}/${expectedEntry}`));

      const preview = previewInputs(project);
      assert.match(preview.html, /studio-overlay|doc-root/, `${mode}/${framework} preview markup`);
      const doc = buildPreviewHtml(project.scene.engine, 'console.log(1);', preview.overlay === 'document-preview' ? '' : preview.html);
      assert.match(doc.html, /<canvas id="render-canvas"><\/canvas>/);
    }
  }
});

test('game preview pipeline bundles generated core/runtime with the preview entry for both engines', async () => {
  for (const engine of ['threejs', 'babylonjs'] as const) {
    let state = createWorkspaceState(engine, { mode: 'game', framework: 'react' });
    state = workspaceReducer(state, { type: 'set-game-entry', pageId: state.history.present.pages[0].id });
    const project = state.history.present;
    const compiled = await compileProject(project, licenseTable);
    const virtualFiles = compiled.files
      .filter((file) => /^src\/(content|game\/(core|runtime|entry))\.ts$/.test(file.path))
      .map((file) => ({ path: file.path, content: file.content }));
    const bundle = await bundleVirtualFiles(
      [...virtualFiles, { path: GAME_PREVIEW_ENTRY, content: gamePreviewEntrySource() }],
      GAME_PREVIEW_ENTRY,
    );
    assert.ok(bundle.size > 5000, `bundle too small: ${bundle.size}`);
    assert.match(bundle.js, /function createGameCore/);
    if (engine === 'threejs') {
      assert.match(bundle.js, /from "three"/);
    } else {
      assert.match(bundle.js, /from "@babylonjs\/core"/);
      assert.doesNotMatch(bundle.js, /from "three"/);
    }
    assert.doesNotMatch(bundle.js, /from ['"]\.\//);
    const doc = buildPreviewHtml(engine, bundle.js, renderGamePreviewOverlayHtml(project));
    assert.match(doc.html, engine === 'threejs' ? /"three":"\.\/vendor\/three\.mjs"/ : /"@babylonjs\/core":"\.\/vendor\/babylon\.mjs"/);
    assert.match(doc.html, /data-level="0"/);
    assert.match(doc.html, /function createGameCore/);
    assert.ok(doc.lineOffset > 10);
  }
});

test('editing pages and blocks in the workspace flows into generated content and document preview', async () => {
  let state = createWorkspaceState('threejs', { mode: 'document', framework: 'vue' });
  const pageId = state.history.present.pages[0].id;
  state = workspaceReducer(state, { type: 'add-block', pageId, blockType: 'heading' });
  const blockId = state.selectedBlockId!;
  state = workspaceReducer(state, { type: 'update-block', pageId, blockId, patch: { text: '年度产品发布 <script>alert(1)</script>' } });
  state = workspaceReducer(state, { type: 'update-page', pageId, patch: { title: '发布概览', subtitle: '2026 路线图' } });
  state = workspaceReducer(state, { type: 'add-page', kind: 'slide' });
  assert.equal(state.history.present.pages.length, 2, 'blank project starts with one page');

  const compiled = await compileProject(state.history.present, licenseTable);
  const content = compiled.files.find((file) => file.path === 'src/content.ts')!.content;
  assert.match(content, /发布概览/);
  assert.match(content, /2026 路线图/);
  assert.match(content, /年度产品发布/);
  assert.match(compiled.files.find((file) => file.path === 'src/App.vue')!.content, /from 'vue'/);

  const previewHtml = renderDocumentPreviewHtml(state.history.present);
  assert.match(previewHtml, /发布概览/);
  assert.match(previewHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(previewHtml, /<script>alert\(1\)<\/script>/);
  assert.equal((previewHtml.match(/class="slide-sheet"/g) || []).length, 2);
});

test('switching mode and framework through workspace actions rebuilds pages and regenerated project files', async () => {
  let state = createWorkspaceState('threejs');
  state = workspaceReducer(state, { type: 'set-mode', mode: 'game' });
  state = workspaceReducer(state, { type: 'set-framework', framework: 'vue' });
  const levelPageId = state.history.present.pages[0].id;
  await assert.rejects(() => compileProject(state.history.present, licenseTable), /需要先定义入口关卡/);
  state = workspaceReducer(state, { type: 'set-game-entry', pageId: levelPageId });
  assert.equal(state.history.present.entryPageId, levelPageId);
  const gameCompiled = await compileProject(state.history.present, licenseTable);
  assert.equal(gameCompiled.framework, 'vue');
  assert.equal(gameCompiled.entryPageId, levelPageId);
  assert.ok(gameCompiled.files.some((file) => file.path === 'src/game/GameStage.vue'));
  assert.ok(gameCompiled.files.some((file) => file.path === 'src/App.vue'));
  assert.ok(gameCompiled.files.some((file) => file.path === 'src/game/entry.ts'));
  assert.match(gameCompiled.files.find((file) => file.path === 'src/game/entry.ts')!.content, new RegExp(`ENTRY_PAGE_ID = "${levelPageId}"`));
  assert.match(gameCompiled.files.find((file) => file.path === 'src/content.ts')!.content, /LIMIT|LEVEL/);

  state = workspaceReducer(state, { type: 'update-level', pageId: levelPageId, patch: { goal: 'survive', targetCount: 12, timeLimit: 0, playerSpeed: 7.5, reward: '生存徽章' } });
  const levelCompiled = await compileProject(state.history.present, licenseTable);
  const content = levelCompiled.files.find((file) => file.path === 'src/content.ts')!.content;
  assert.match(content, /"goal": "survive"/);
  assert.match(content, /"targetCount": 12/);
  assert.match(content, /"reward": "生存徽章"/);

  state = workspaceReducer(state, { type: 'set-mode', mode: 'demo' });
  const demoCompiled = await compileProject(state.history.present, licenseTable);
  assert.ok(demoCompiled.files.some((file) => file.path === 'src/App.vue'));
  assert.match(demoCompiled.files.find((file) => file.path === 'src/content.ts')!.content, /"mode": "demo"/);
  assert.equal(demoCompiled.files.some((file) => file.path === 'src/game/core.ts'), false);
});

test('workspace actions compose into a valid undo stack for page content edits', () => {
  const state = run([
    { type: 'set-mode', mode: 'document' },
    { type: 'add-page', kind: 'slide' },
  ]);
  const added = state.selectedPageId!;
  const undo = workspaceReducer(state, { type: 'undo' });
  assert.equal(undo.history.present.pages.some((page) => page.id === added), false);
  assert.notEqual(undo.selectedPageId, added);
  const redo = workspaceReducer(undo, { type: 'redo' });
  assert.equal(redo.history.present.pages.some((page) => page.id === added), true);
  assert.equal(redo.history.present.pages.length, state.history.present.pages.length);
});
