import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPage, addTextBlock, createBlankProject, withPages,
  type ProjectDocument,
} from '@web3d/project-model';
import {
  SCENE_STAGE_SCRIPT, publishHtml, sceneStageImports, sceneStageVendorAssets,
} from '../../src/index.ts';

function sceneProject(options: { engine?: 'threejs' | 'babylonjs'; name?: string; pages?: number } = {}): ProjectDocument {
  let project = createBlankProject({ mode: 'demo', name: options.name || '3D 演示 <x>', engine: options.engine || 'threejs' });
  const first = withPages(project, addTextBlock(project.pages, project.pages[0].id, 'scene3d', null, {
    title: '空间轨道 <3D>', caption: '真实 WebGL 舞台', height: 320,
  }).pages);
  project = first;
  for (let i = 1; i < (options.pages || 1); i += 1) {
    project = withPages(project, addPage(project.pages, { kind: 'demo', title: `第 ${i + 1} 页` }).pages);
  }
  return project;
}

const VENDOR = { 'three.mjs': 'export const THREE = 1;', 'rapier.mjs': 'export default { init() {} };' };
const CODE = 'console.log("</script><script>alert(1)</script>");';

test('scene stage vendor assets follow engine, physics usage and scene3d presence', () => {
  const plain = createBlankProject({ mode: 'demo' });
  assert.deepEqual(sceneStageVendorAssets(plain), []);
  assert.deepEqual(sceneStageImports(plain), {});

  assert.deepEqual(sceneStageVendorAssets(sceneProject()), ['three.mjs', 'rapier.mjs']);
  assert.deepEqual(sceneStageImports(sceneProject()), {
    three: 'three.mjs',
    'three/addons/controls/OrbitControls.js': 'three.mjs',
    '@dimforge/rapier3d-compat': 'rapier.mjs',
  });

  const babylon = sceneProject({ engine: 'babylonjs' });
  assert.deepEqual(sceneStageVendorAssets(babylon), ['babylon.mjs', 'havok.mjs']);
  assert.deepEqual(sceneStageImports(babylon), {
    '@babylonjs/core': 'babylon.mjs',
    '@babylonjs/havok': 'havok.mjs',
  });
});

test('scene stage guide script parses and never embeds a raw closing script tag', () => {
  assert.doesNotThrow(() => new Function(SCENE_STAGE_SCRIPT));
  assert.doesNotMatch(SCENE_STAGE_SCRIPT, /<\/script/i);
  assert.match(SCENE_STAGE_SCRIPT, /IntersectionObserver/);
  assert.match(SCENE_STAGE_SCRIPT, /createObjectURL/);
});

test('single-file publish embeds an inline WebGL stage with escaped config and vendor sources', () => {
  const result = publishHtml(sceneProject(), { sceneStage: { code: CODE }, vendor: VENDOR });
  assert.equal(result.liveScene, true);
  assert.equal(result.tier, 'three');
  const html = result.files[0].content;
  assert.match(html, /data-scene-stage/);
  assert.match(html, /<iframe class="blk-scene3d-frame" data-scene-frame title="空间轨道 &lt;3D&gt;" loading="lazy"><\/iframe>/);
  assert.doesNotMatch(html, /class="blk-cube"|<div class="blk-scene3d-stage"/);
  assert.match(html, /blk-scene3d-live/);
  assert.match(html, /data-pub-vendor="three\.mjs"/);
  assert.match(html, /data-pub-vendor="rapier\.mjs"/);
  assert.match(html, /blk-scene3d-live::after \{ content: '3D LIVE'; \}/);

  const configMatch = html.match(/<script type="application\/json" data-pub-scene>([\s\S]*?)<\/script>/);
  assert.ok(configMatch, 'scene config script present');
  const config = JSON.parse(configMatch[1]) as { mode: string; base: string; code: string; imports: Record<string, string> };
  assert.deepEqual({ mode: config.mode, base: config.base, code: config.code, imports: config.imports }, {
    mode: 'inline',
    base: './',
    code: CODE,
    imports: {
      three: 'three.mjs',
      'three/addons/controls/OrbitControls.js': 'three.mjs',
      '@dimforge/rapier3d-compat': 'rapier.mjs',
    },
  });
  assert.doesNotMatch(html, /<\/script><script>alert\(1\)/);

  const vendorMatch = html.match(/<script type="application\/json" data-pub-vendor="three\.mjs">([\s\S]*?)<\/script>/);
  assert.ok(vendorMatch);
  assert.equal(JSON.parse(vendorMatch[1]), VENDOR['three.mjs']);
  assert.match(html, /<script>\n\(function \(\) \{\n  var configEl/);
});

test('publish rejects missing vendor assets, empty stage code and keeps placeholder without stage', () => {
  const project = sceneProject();
  assert.throws(
    () => publishHtml(project, { sceneStage: { code: CODE }, vendor: { 'three.mjs': 'x' } }),
    /缺少 3D 舞台运行时资源：rapier\.mjs/,
  );
  assert.throws(
    () => publishHtml(project, { sceneStage: { code: '   ' }, vendor: VENDOR }),
    /sceneStage\.code 不能为空/,
  );
  const plain = publishHtml(project);
  assert.equal(plain.liveScene, false);
  assert.match(plain.files[0].content, /class="blk-cube"/);
  assert.doesNotMatch(plain.files[0].content, /data-pub-scene/);
});

test('multi-file publish shares vendor assets and gives each page the right base prefix', () => {
  const project = sceneProject({ pages: 3 });
  const result = publishHtml(project, {
    format: 'multi-file',
    sceneStage: { code: CODE },
    vendor: VENDOR,
  });
  assert.equal(result.liveScene, true);
  const byPath = new Map(result.files.map((file) => [file.path, file.content]));
  assert.equal(byPath.get('vendor/three.mjs'), VENDOR['three.mjs']);
  assert.equal(byPath.get('vendor/rapier.mjs'), VENDOR['rapier.mjs']);
  assert.equal(byPath.get('assets/scene.js'), SCENE_STAGE_SCRIPT);

  const index = byPath.get('index.html')!;
  assert.match(index, /data-scene-stage/);
  assert.doesNotMatch(index, /class="blk-cube"|<div class="blk-scene3d-stage"/);
  assert.match(index, /src="\.\/assets\/scene\.js"/);
  const indexConfig = JSON.parse(index.match(/<script type="application\/json" data-pub-scene>([\s\S]*?)<\/script>/)![1]);
  assert.equal(indexConfig.mode, 'files');
  assert.equal(indexConfig.base, './');
  assert.equal(indexConfig.code, CODE);

  const secondPath = result.files.find((file) => file.path.startsWith('pages/'))!.path;
  const second = byPath.get(secondPath)!;
  assert.match(second, /src="\.\.\/assets\/publish\.js"/);
  assert.equal((second.match(/data-pub-scene|assets\/scene\.js/g) || []).length, 0);
  assert.equal((second.match(/class="blk-cube"/g) || []).length, 0);
});

test('multi-file stage config only appears on pages that contain a scene3d block', () => {
  const base = createBlankProject({ mode: 'demo', name: '多页 3D' });
  let pages = [base.pages[0]];
  pages = addPage(pages, { kind: 'demo', title: '3D 页' }).pages;
  pages = addPage(pages, { kind: 'demo', title: '尾页' }).pages;
  pages = addTextBlock(pages, pages[1].id, 'scene3d', null, { title: '第二页 3D' }).pages;
  const project = withPages(base, pages);
  const result = publishHtml(project, { format: 'multi-file', sceneStage: { code: CODE }, vendor: VENDOR });
  assert.equal(result.liveScene, true);
  const byPath = new Map(result.files.map((file) => [file.path, file.content]));
  const index = byPath.get('index.html')!;
  assert.doesNotMatch(index, /data-pub-scene|assets\/scene\.js|data-scene-stage/);

  const pagePaths = result.files.filter((file) => file.path.startsWith('pages/')).map((file) => file.path);
  const second = byPath.get(pagePaths[0])!;
  assert.match(second, /"base":"\.\.\/"/);
  assert.match(second, /"mode":"files"/);
  assert.match(second, /data-scene-stage/);
  assert.match(second, /src="\.\.\/assets\/scene\.js"/);
  assert.doesNotMatch(second, /class="blk-cube"/);

  const third = byPath.get(pagePaths[1])!;
  assert.doesNotMatch(third, /data-pub-scene|assets\/scene\.js|data-scene-stage/);
});
