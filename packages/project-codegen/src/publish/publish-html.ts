import { isWidgetBlock, type PageDocument, type ProjectDocument } from '@web3d/project-model';
import { buildStyles } from '../emit/common/styles.ts';
import { escapeHtml } from '../emit/common/text.ts';
import type { PreviewScope } from '../preview/block-html.ts';
import type { ProjectFile } from '../types.ts';
import { publishPageFilename, renderPublishPage } from './page-html.ts';
import { PRESENTATION_CSS } from './presentation/presentation-css.ts';
import {
  buildJumpSelect, buildPresentationControls, buildPresentationOverlays, buildPresentationProgress, buildScrollControls,
} from './presentation/presentation-markup.ts';
import { PPT_SCRIPT } from './presentation/ppt-script.ts';
import { buildGgbRuntimeScript, hasGgbScripts } from './ggb-runtime.ts';
import { CONTROLS_SCRIPT } from './controls-script.ts';
import { WIDGET_CSS } from './widget-css.ts';
import { WIDGETS_SCRIPT } from './widgets-script.ts';
import { SPA_STEP_CSS, SPA_STEP_SCRIPT, renderSpaStepOverview } from './spa-steps.ts';
import { defaultPresetFor, resolveHtmlPublishTier, resolvePptTransition } from './presets.ts';
import { SCENE_STAGE_SCRIPT, sceneStageImports, sceneStageVendorAssets } from './scene-stage.ts';
import { MULTI_FILE_SCRIPT, SCROLL_SCRIPT } from './scripts.ts';
import type {
  HtmlLogicPreset, HtmlPptTransition, HtmlPublishFormat, HtmlPublishOptions, HtmlPublishResult, HtmlPublishTier,
} from './types.ts';

/** 成品 HTML 版式（幻灯片纸张 + 底部翻页控件 + 多文件链接导航）。文本块样式复用 document 主题。 */
const PUBLISH_CSS = `body.pub-export { background: #eef2f8; color: #1c2433; }
.pub-stage { min-height: 100vh; }
.pub-page { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 36px 24px 88px; }
.pub-page[hidden] { display: none !important; }
body.pub-preset-plain .pub-page { min-height: 0; padding: 24px; }
body.pub-preset-scroll { overflow: hidden; }
body.pub-preset-scroll .pub-stage { height: 100vh; overflow-y: auto; scroll-snap-type: y mandatory; scroll-behavior: smooth; }
body.pub-preset-scroll .pub-page { scroll-snap-align: start; scroll-snap-stop: always; }
.pub-sheet { width: min(960px, 100%); min-height: min(640px, calc(100vh - 132px)); display: flex; flex-direction: column; padding: 48px 56px; border-radius: 16px; background: #fff; box-shadow: 0 24px 60px rgba(31, 45, 77, 0.14); }
.pub-eyebrow { margin: 0 0 8px; font-size: 12px; letter-spacing: 0.18em; color: #2563eb; }
.pub-title { margin: 0 0 6px; font-size: clamp(26px, 3.4vw, 40px); line-height: 1.2; }
.pub-subtitle { margin: 0 0 20px; color: #55627a; font-size: 16px; }
.pub-blocks { flex: 1; align-content: flex-start; }
.pub-counter { margin: 24px 0 0; padding-top: 14px; border-top: 1px solid #d9e1ee; color: #55627a; font-size: 12px; letter-spacing: 0.12em; }
.pub-controls { position: fixed; left: 50%; bottom: 20px; z-index: 5; transform: translateX(-50%); display: flex; align-items: center; gap: 12px; padding: 8px 14px; border-radius: 999px; background: rgba(255, 255, 255, 0.92); border: 1px solid #d9e1ee; box-shadow: 0 12px 30px rgba(31, 45, 77, 0.16); }
.pub-controls button { border: 1px solid #d9e1ee; background: #fff; color: #1c2433; border-radius: 999px; padding: 6px 16px; cursor: pointer; font: inherit; }
.pub-controls button:disabled { opacity: 0.4; cursor: not-allowed; }
.pub-dots { display: flex; gap: 6px; }
.pub-dots button { width: 9px; height: 9px; padding: 0; border: none; border-radius: 50%; background: #c3cee0; cursor: pointer; }
.pub-dots button.active { background: #2563eb; }
.pub-jump { display: inline-flex; align-items: center; gap: 6px; color: #55627a; font-size: 12px; white-space: nowrap; }
.pub-jump select { max-width: 190px; border: 1px solid #d9e1ee; border-radius: 999px; background: #fff; color: #1c2433; padding: 5px 10px; font: inherit; cursor: pointer; }
.pub-nav { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 24px; padding-top: 14px; border-top: 1px solid #d9e1ee; }
.pub-btn { display: inline-block; border: 1px solid #d9e1ee; background: #fff; color: #1c2433; border-radius: 999px; padding: 6px 16px; font-size: 13px; text-decoration: none; }
.pub-btn.is-disabled { opacity: 0.4; pointer-events: none; }
.pub-nav-counter { color: #55627a; font-size: 12px; letter-spacing: 0.12em; }
.blk-scene3d-live { background: #0a1020; }
.blk-scene3d-frame { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; display: block; background: #0a1020; }
.blk-scene3d-live::after { content: '3D LIVE'; }
.blk-scene3d-live .blk-scene3d-meta { z-index: 1; text-shadow: 0 1px 4px rgba(8, 14, 28, 0.9); }

/* 16:9 自由画布：与编辑器共享 1280×720 逻辑坐标，按百分比等比缩放 */
.pub-canvas-sheet { position: relative; aspect-ratio: 16 / 9; width: min(960px, 100%); min-height: 0; padding: 0; overflow: hidden; }
.pub-canvas-title { position: absolute; left: 3.75%; right: 3.75%; top: 3.6%; z-index: 1; pointer-events: none; }
.pub-canvas-title .pub-title { margin: 0; font-size: 26px; }
.pub-canvas-title .pub-subtitle { margin: 2px 0 0; font-size: 12px; }
.pub-canvas-blocks { position: absolute; inset: 0; }
.pub-canvas-item { position: absolute; display: flex; flex-direction: column; justify-content: center; box-sizing: border-box; }
.pub-canvas-item > * { flex: 0 0 auto; width: 100%; max-width: 100%; }
.pub-canvas-item .blk-heading { font-size: 22px; margin: 0; }
.pub-canvas-item .blk-heading.level-1 { font-size: 30px; }
.pub-canvas-item .blk-heading.level-3 { font-size: 16px; }
.pub-canvas-item .blk-paragraph, .pub-canvas-item .blk-bullets, .pub-canvas-item .blk-textbox { font-size: 12px; line-height: 1.6; margin: 0; }
.pub-canvas-item .blk-callout, .pub-canvas-item .blk-formula, .pub-canvas-item .blk-state-text { font-size: 12px; padding: 6px 10px; }
.pub-canvas-item .blk-scene3d { height: 100% !important; }
.pub-canvas-sheet > .pub-counter { position: absolute; right: 20px; bottom: 10px; margin: 0; padding: 0; border: 0; z-index: 1000; }
@media (max-width: 720px) { .pub-sheet { padding: 28px 22px; } .pub-canvas-sheet { padding: 0; } }
`;

function publishCss(): string {
  return `${buildStyles('document')}\n/* ===== html publish ===== */\n${PUBLISH_CSS}\n${WIDGET_CSS}\n${PRESENTATION_CSS}\n${SPA_STEP_CSS}`;
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** JSON 内联进 <script> 时把 `<` 转义为 \u003c，确保内容里不会出现 `</script>` 提前闭合标签。 */
function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

interface LiveSceneContext {
  code: string;
  imports: Record<string, string>;
  vendor: Record<string, string>;
  /** 实际需要随成品提供的 vendor 文件名（three.mjs / rapier.mjs / ...） */
  assets: string[];
}

/** 单文件成品：内联 vendor 源码 + 场景配置 + 舞台引导脚本（可见时由脚本转 Blob URL 挂载）。 */
function singleFileScene(live: LiveSceneContext): string {
  const vendorScripts = live.assets
    .map((name) => `<script type="application/json" data-pub-vendor="${escapeHtml(name)}">${jsonForScript(live.vendor[name])}</script>`)
    .join('\n');
  const config = { mode: 'inline', base: './', code: live.code, imports: live.imports };
  const parts = [vendorScripts, `<script type="application/json" data-pub-scene>${jsonForScript(config)}</script>`, `<script>\n${SCENE_STAGE_SCRIPT}\n</script>`];
  return parts.filter((part) => part.length > 0).join('\n');
}

/** 多文件成品：每页只内联场景配置，运行时 assets/scene.js 与 vendor/*.mjs 共享。 */
function multiFileSceneConfig(live: LiveSceneContext, base: string): string {
  const config = { mode: 'files', base, code: live.code, imports: live.imports };
  return `<script type="application/json" data-pub-scene>${jsonForScript(config)}</script>`;
}

function singleFileHtml(
  project: ProjectDocument, tier: HtmlPublishTier, preset: HtmlLogicPreset, scope: PreviewScope,
  liveScene: LiveSceneContext | null, transition: HtmlPptTransition,
  ggbRuntime: string, isSpa = false,
): string {
  const pages = project.pages;
  const total = pages.length;
  // SPA 模式使用 SPA_STEP_SCRIPT 自带的上一步/下一步/跳转/树形大纲，避免与 PPT 放映栏重复
  const navigable = !isSpa && preset !== 'plain' && total > 1;
  const slideShow = preset === 'ppt' && navigable;
  const pagesHtml = pages
    .map((page, index) => renderPublishPage(page, index, total, scope, {
      hidden: slideShow && index > 0,
      liveScene: Boolean(liveScene),
    }))
    .join('\n');
  const progress = slideShow ? `\n${buildPresentationProgress(100 / total)}` : '';
  const controls = navigable ? `\n${slideShow ? buildPresentationControls(pages) : buildScrollControls(pages)}` : '';
  const overlays = slideShow ? `\n${buildPresentationOverlays()}` : '';
  const script = navigable ? `\n<script>\n${preset === 'scroll' ? SCROLL_SCRIPT : PPT_SCRIPT}\n</script>` : '';
  const sceneScripts = liveScene ? `\n${singleFileScene(liveScene)}` : '';
  const ggbScripts = ggbRuntime ? `\n<script>\n${ggbRuntime}\n</script>` : '';
  const hasControls = project.pages.some((page) => page.blocks.some((block) =>
    block.type === 'dropdown' || block.type === 'input' || block.type === 'checkbox' || block.type === 'slider'
    || isWidgetBlock(block)));
  const controlsScript = hasControls ? `\n<script>\n${CONTROLS_SCRIPT}\n${WIDGETS_SCRIPT}\n</script>` : '';
  const bodyTag = slideShow
    ? `<body class="pub-export pub-preset-${preset} pub-transition-${transition}${isSpa ? ' pub-spa' : ''}" data-pub-transition="${transition}"${isSpa ? ' data-spa="true"' : ''}>`
    : `<body class="pub-export pub-preset-${preset}${isSpa ? ' pub-spa' : ''}"${isSpa ? ' data-spa="true"' : ''}>`;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="generator" content="Web3D Studio · html-publish · tier=${tier} · preset=${preset}" />
<title>${escapeHtml(project.name)}</title>
<style>
${publishCss()}
</style>
</head>
${bodyTag}
<main class="pub-stage" data-pub-stage>
${isSpa ? `${renderSpaStepOverview(project)}\n` : ''}${pagesHtml}
</main>${progress}${controls}${overlays}${script}${sceneScripts}${ggbScripts}${controlsScript}${isSpa ? `\n<script>\n${SPA_STEP_SCRIPT}\n</script>` : ''}
</body>
</html>
`;
}

interface MultiPageLinks {
  prevHref: string | null;
  nextHref: string | null;
  assetPrefix: string;
}

function pageLinks(pages: PageDocument[], index: number): MultiPageLinks {
  const last = pages.length - 1;
  const prevHref = index === 0 ? null : index === 1 ? '../index.html' : publishPageFilename(pages[index - 1], index - 1);
  const nextHref = index === last ? null : index === 0 ? `pages/${publishPageFilename(pages[1], 1)}` : publishPageFilename(pages[index + 1], index + 1);
  return { prevHref, nextHref, assetPrefix: index === 0 ? './' : '../' };
}

function multiFilePageNav(pages: PageDocument[], index: number, links: MultiPageLinks): string {
  if (pages.length < 2) return '';
  const prev = links.prevHref
    ? `<a class="pub-btn" data-pub-nav="prev" href="${escapeHtml(links.prevHref)}">← 上一页</a>`
    : '<span class="pub-btn is-disabled" data-pub-nav="prev" aria-disabled="true">← 上一页</span>';
  const next = links.nextHref
    ? `<a class="pub-btn" data-pub-nav="next" href="${escapeHtml(links.nextHref)}">下一页 →</a>`
    : '<span class="pub-btn is-disabled" data-pub-nav="next" aria-disabled="true">下一页 →</span>';
  const counter = `${String(index + 1).padStart(2, '0')} / ${String(pages.length).padStart(2, '0')}`;
  const present = '<button type="button" class="pub-btn" data-pub-fullscreen aria-pressed="false" title="全屏放映（F）">⛶ 放映</button>';
  const hrefs = pages.map((_, pageIndex) => pageIndex === 0
    ? (index === 0 ? 'index.html' : '../index.html')
    : (index === 0 ? `pages/${publishPageFilename(pages[pageIndex], pageIndex)}` : publishPageFilename(pages[pageIndex], pageIndex)));
  const jump = buildJumpSelect(pages, index, hrefs);
  return `\n  <nav class="pub-nav" aria-label="翻页">${prev}<span class="pub-nav-counter">${counter}</span>${jump}${present}${next}</nav>`;
}

function multiFilePage(project: ProjectDocument, preset: HtmlLogicPreset, scope: PreviewScope, index: number, liveScene: LiveSceneContext | null, ggbRuntime: string): string {
  const pages = project.pages;
  const page = pages[index];
  const links = pageLinks(pages, index);
  const body = renderPublishPage(page, index, pages.length, scope, {
    footer: multiFilePageNav(pages, index, links),
    liveScene: Boolean(liveScene),
  });
  const progress = pages.length > 1 ? `\n${buildPresentationProgress(((index + 1) / pages.length) * 100)}` : '';
  const pageHasScene = Boolean(liveScene) && page.blocks.some((block) => block.type === 'scene3d');
  const sceneConfig = pageHasScene && liveScene ? `\n${multiFileSceneConfig(liveScene, links.assetPrefix)}` : '';
  const sceneScript = pageHasScene ? `\n<script src="${links.assetPrefix}assets/scene.js"></script>` : '';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(page.title)} · ${escapeHtml(project.name)}</title>
<link rel="stylesheet" href="${links.assetPrefix}assets/style.css" />
</head>
<body class="pub-export pub-preset-${preset}">${progress}
<main class="pub-stage" data-pub-stage>
${body}
</main>${sceneConfig}
<script src="${links.assetPrefix}assets/publish.js"></script>${sceneScript}${ggbRuntime ? `\n<script src="${links.assetPrefix}assets/ggb-runtime.js"></script>` : ''}
</body>
</html>
`;
}

function multiFileOutput(project: ProjectDocument, preset: HtmlLogicPreset, scope: PreviewScope, liveScene: LiveSceneContext | null, ggbRuntime: string): ProjectFile[] {
  const pages = project.pages;
  const files: ProjectFile[] = [];
  pages.forEach((page, index) => {
    const path = index === 0 ? 'index.html' : `pages/${publishPageFilename(page, index)}`;
    files.push({ path, content: multiFilePage(project, preset, scope, index, liveScene, ggbRuntime) });
  });
  files.push({ path: 'assets/style.css', content: publishCss() });
  const hasControls = project.pages.some((page) => page.blocks.some((block) =>
    block.type === 'dropdown' || block.type === 'input' || block.type === 'checkbox' || block.type === 'slider'
    || isWidgetBlock(block)));
  files.push({ path: 'assets/publish.js', content: hasControls ? `${MULTI_FILE_SCRIPT}\n${CONTROLS_SCRIPT}\n${WIDGETS_SCRIPT}` : MULTI_FILE_SCRIPT });
  if (ggbRuntime) files.push({ path: 'assets/ggb-runtime.js', content: ggbRuntime });
  if (liveScene) {
    files.push({ path: 'assets/scene.js', content: SCENE_STAGE_SCRIPT });
    for (const name of liveScene.assets) files.push({ path: `vendor/${name}`, content: liveScene.vendor[name] });
  }
  return files;
}

/**
 * 将项目文档发布为 HTML 成品：
 * - 自动判定层级（interactive / three / multipage）
 * - single-file：单 HTML（内联样式与翻页脚本，逻辑预设 ppt / scroll / plain；
 *   ppt 预设带放映级交互：全屏放映、幻灯片总览、快捷键帮助、黑白屏、进度条、翻页转场与 #页码 深链）
 * - multi-file：index.html + pages/*.html + assets/style.css + assets/publish.js，链接翻页、脱 JS 可用
 */
export function publishHtml(project: ProjectDocument, options: HtmlPublishOptions = {}): HtmlPublishResult {
  const tier = resolveHtmlPublishTier(project);
  const isSpa = project.outputMode === 'spa';
  const format: HtmlPublishFormat = isSpa ? 'single-file' : (options.format || 'single-file');
  const preset: HtmlLogicPreset = options.preset || defaultPresetFor(tier);
  const transition = resolvePptTransition(options.transition);
  const scope: PreviewScope = project.variables || {};
  const hasScene3d = project.pages.some((page) => page.blocks.some((block) => block.type === 'scene3d'));
  let liveScene: LiveSceneContext | null = null;
  if (options.sceneStage && hasScene3d) {
    const code = options.sceneStage.code.trim();
    if (!code) throw new Error('sceneStage.code 不能为空');
    const assets = sceneStageVendorAssets(project);
    const vendor = options.vendor || {};
    const missing = assets.filter((name) => typeof vendor[name] !== 'string');
    if (missing.length > 0) {
      throw new Error(`缺少 3D 舞台运行时资源：${missing.join('、')}（请通过 publishHtml 的 vendor 选项传入）`);
    }
    liveScene = { code, imports: sceneStageImports(project), vendor, assets };
  }
  const scriptCount = options.includeGgbScripts ? hasGgbScripts(project) : 0;
  const ggbRuntime = scriptCount > 0 ? buildGgbRuntimeScript(project, project.scripts || []) : '';
  const files: ProjectFile[] = format === 'multi-file'
    ? multiFileOutput(project, preset, scope, liveScene, ggbRuntime)
    : [{ path: 'index.html', content: singleFileHtml(project, tier, preset, scope, liveScene, transition, ggbRuntime, isSpa) }];
  const result: HtmlPublishResult = {
    tier,
    format,
    preset,
    entry: files[0].path,
    pageCount: project.pages.length,
    files,
    totalBytes: files.reduce((sum, file) => sum + utf8Bytes(file.content), 0),
    liveScene: Boolean(liveScene),
    ggbScripts: scriptCount,
  };
  if (preset === 'ppt' && format === 'single-file' && project.pages.length > 1) result.transition = transition;
  return result;
}

/** 打印 / PDF 源样式：每张幻灯片独立分页，去掉屏幕阴影与页面背景；仅 @media print 生效，屏幕成品不受影响。 */
const PDF_PRINT_CSS = `@media print {
  body.pub-export { background: #fff; }
  .pub-stage { min-height: 0; }
  .pub-page { min-height: 0; padding: 0 0 18px; align-items: flex-start; break-after: page; page-break-after: always; }
  .pub-page:last-of-type { break-after: auto; page-break-after: auto; padding-bottom: 0; }
  .pub-sheet { width: 100%; min-height: 0; padding: 28px 32px; border: 1px solid #d9e1ee; border-radius: 10px; box-shadow: none; }
  .pub-canvas-sheet { width: 100%; padding: 0; aspect-ratio: 16 / 9; }
}`;

/** 编辑器页面列表缩略图专用版式：单页铺满视口、无阴影/圆角/翻页计数，供离屏截图后重采样。 */
const THUMBNAIL_PAGE_CSS = `.pub-page { min-height: 100vh; padding: 0; align-items: stretch; }
.pub-sheet { width: 100%; min-height: 100vh; height: 100vh; box-sizing: border-box; padding: 22px 26px; border: none; border-radius: 0; box-shadow: none; }
.pub-eyebrow { margin: 0 0 4px; font-size: 8px; }
.pub-title { margin: 0 0 4px; font-size: 20px; }
.pub-subtitle { margin: 0 0 10px; font-size: 11px; }
.pub-counter { display: none; }
.pub-blocks { gap: 6px 10px; }`;

/**
 * 单页缩略图源 HTML（编辑器页面列表用）：只渲染指定页（已转义），无脚本与翻页控件。
 * 由桌面壳离屏截图并交给原生缩略图重采样；浏览器版不调用。
 */
export function publishPageThumbnailSource(project: ProjectDocument, index: number): string {
  const page = project.pages[index];
  if (!page) throw new RangeError(`页面索引越界：${index}`);
  const scope: PreviewScope = project.variables || {};
  const body = renderPublishPage(page, index, project.pages.length, scope);
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(page.title)} · ${escapeHtml(project.name)}</title>
<style>
${publishCss()}
${THUMBNAIL_PAGE_CSS}
</style>
</head>
<body class="pub-export pub-preset-plain">
<main class="pub-stage" data-pub-stage>
${body}
</main>
</body>
</html>
`;
}

/**
 * PDF / 打印源：plain 单文件版式（全部页面平铺、不注入翻页脚本），追加 @media print 分页规则。
 * 交给桌面壳 Chromium printToPDF 时每张 .pub-page 独立成页；不放翻页控件，避免混进 PDF。
 */
export function publishPdfSource(project: ProjectDocument): string {
  const html = publishHtml(project, { format: 'single-file', preset: 'plain' }).files[0].content;
  return html.replace('</style>', `${PDF_PRINT_CSS}\n</style>`);
}
