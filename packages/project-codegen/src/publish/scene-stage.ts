import { sceneUsesPhysics } from '@web3d/scene-codegen';
import type { ProjectDocument } from '@web3d/project-model';

/**
 * 3D HTML 真实 WebGL 舞台的运行时资源与引导脚本。
 * 路径：src/publish/scene-stage.ts —— 只负责「需要哪些 vendor 资源」「裸导入怎么映射」「iframe 怎么挂载」。
 */

/** 成品里 3D 舞台需要的 vendor 资源文件名（相对 vendor 目录）。没有 scene3d 块时返回空数组。 */
export function sceneStageVendorAssets(project: ProjectDocument): string[] {
  const hasScene = project.pages.some((page) => page.blocks.some((block) => block.type === 'scene3d'));
  if (!hasScene) return [];
  const engine = project.scene.engine;
  const assets: string[] = engine === 'threejs' ? ['three.mjs'] : engine === 'babylonjs' ? ['babylon.mjs'] : [];
  if (sceneUsesPhysics(project.scene)) {
    if (engine === 'threejs') assets.push('rapier.mjs');
    else if (engine === 'babylonjs') assets.push('havok.mjs');
  }
  return assets;
}

/** 场景代码的裸导入 → vendor 文件名的 importmap 映射（键与场景编译器 emit 的 import 一致）。 */
export function sceneStageImports(project: ProjectDocument): Record<string, string> {
  const hasScene = project.pages.some((page) => page.blocks.some((block) => block.type === 'scene3d'));
  if (!hasScene) return {};
  const engine = project.scene.engine;
  const physics = sceneUsesPhysics(project.scene);
  if (engine === 'threejs') {
    const imports: Record<string, string> = {
      three: 'three.mjs',
      'three/addons/controls/OrbitControls.js': 'three.mjs',
    };
    if (physics) imports['@dimforge/rapier3d-compat'] = 'rapier.mjs';
    return imports;
  }
  if (engine === 'babylonjs') {
    const imports: Record<string, string> = { '@babylonjs/core': 'babylon.mjs' };
    if (physics) imports['@babylonjs/havok'] = 'havok.mjs';
    return imports;
  }
  return {};
}

/**
 * 3D HTML 舞台引导脚本（原生 JS，无依赖，可离线运行）：
 * - 读取页面里的 [data-pub-scene] JSON 配置（engine / mode / base / code / imports）
 * - 为每个 [data-scene-stage] 里的 iframe 生成 srcdoc：importmap + 内联场景模块 + 全屏 canvas
 * - mode=inline：把 [data-pub-vendor] 里的 vendor 源码转成 Blob URL（单文件成品自包含）
 * - mode=files：使用 <base href> 解析 ./vendor/*.mjs（多文件成品共享 vendor 目录）
 * - 隐藏页（PPT）与滚动页由 IntersectionObserver 在进入视口时才挂载，避免后台 WebGL 循环
 */
export const SCENE_STAGE_SCRIPT = `(function () {
  var configEl = document.querySelector('[data-pub-scene]');
  if (!configEl) return;
  var config;
  try { config = JSON.parse(configEl.textContent || 'null'); } catch (error) { return; }
  if (!config || !config.code) return;
  var blobs = {};
  var ESC_LT = String.fromCharCode(92) + 'u003c';
  function blobUrl(name) {
    if (blobs[name]) return blobs[name];
    var el = document.querySelector('[data-pub-vendor="' + name + '"]');
    if (!el) return null;
    var source;
    try { source = JSON.parse(el.textContent || '""'); } catch (error) { return null; }
    var url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    blobs[name] = url;
    return url;
  }
  function importMap() {
    var imports = {};
    var mapping = config.imports || {};
    Object.keys(mapping).forEach(function (specifier) {
      var asset = mapping[specifier];
      var url = config.mode === 'inline' ? blobUrl(asset) : './vendor/' + asset;
      if (url) imports[specifier] = url;
    });
    return JSON.stringify({ imports: imports }).replace(/</g, ESC_LT);
  }
  var documentHtml = '';
  function buildDocument() {
    if (documentHtml) return documentHtml;
    var code = String(config.code).replace(/<\\/script/gi, '<\\\\/script');
    documentHtml = '<!doctype html><html><head><meta charset="utf-8" /><base href="' + (config.base || './') + '" />'
      + '<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0a1020}#render-canvas{width:100%;height:100%;display:block}</style>'
      + '<script type="importmap">' + importMap() + '<\\/script></head><body><canvas id="render-canvas"></canvas>'
      + '<script type="module">' + code + '<\\/script></body></html>';
    return documentHtml;
  }
  function mount(stage) {
    if (stage.getAttribute('data-scene-mounted') === '1') return;
    var frame = stage.querySelector('iframe[data-scene-frame]');
    if (!frame) return;
    stage.setAttribute('data-scene-mounted', '1');
    frame.srcdoc = buildDocument();
  }
  var stages = Array.prototype.slice.call(document.querySelectorAll('[data-scene-stage]'));
  if (!stages.length) return;
  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { mount(entry.target); observer.unobserve(entry.target); }
      });
    }, { rootMargin: '160px' });
    stages.forEach(function (stage) { observer.observe(stage); });
  } else {
    stages.forEach(function (stage) { mount(stage); });
  }
})();`;
