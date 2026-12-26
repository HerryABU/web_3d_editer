import type { PageDocument, ProjectDocument } from '@web3d/project-model';
import { buildStyles } from '../emit/common/styles.ts';
import { escapeHtml } from '../emit/common/text.ts';
import type { PreviewScope } from '../preview/block-html.ts';
import type { ProjectFile } from '../types.ts';
import { publishPageFilename, renderPublishPage } from './page-html.ts';
import { defaultPresetFor, resolveHtmlPublishTier } from './presets.ts';
import { MULTI_FILE_SCRIPT, PPT_SCRIPT, SCROLL_SCRIPT } from './scripts.ts';
import type {
  HtmlLogicPreset, HtmlPublishFormat, HtmlPublishOptions, HtmlPublishResult, HtmlPublishTier,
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
.pub-nav { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 24px; padding-top: 14px; border-top: 1px solid #d9e1ee; }
.pub-btn { display: inline-block; border: 1px solid #d9e1ee; background: #fff; color: #1c2433; border-radius: 999px; padding: 6px 16px; font-size: 13px; text-decoration: none; }
.pub-btn.is-disabled { opacity: 0.4; pointer-events: none; }
.pub-nav-counter { color: #55627a; font-size: 12px; letter-spacing: 0.12em; }
@media (max-width: 720px) { .pub-sheet { padding: 28px 22px; } }
`;

function publishCss(): string {
  return `${buildStyles('document')}\n/* ===== html publish ===== */\n${PUBLISH_CSS}`;
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

function buildControls(pages: PageDocument[]): string {
  const dots = pages.map((page, index) => `<button type="button" data-pub-dot="${index}" class="${index === 0 ? 'active' : ''}" aria-label="第 ${index + 1} 页：${escapeHtml(page.title)}"></button>`).join('');
  return `<nav class="pub-controls" aria-label="翻页"><button type="button" data-pub-prev disabled>← 上一页</button><div class="pub-dots">${dots}</div><button type="button" data-pub-next>下一页 →</button></nav>`;
}

function singleFileHtml(project: ProjectDocument, tier: HtmlPublishTier, preset: HtmlLogicPreset, scope: PreviewScope): string {
  const pages = project.pages;
  const total = pages.length;
  const navigable = preset !== 'plain' && total > 1;
  const pagesHtml = pages
    .map((page, index) => renderPublishPage(page, index, total, scope, {
      hidden: preset === 'ppt' && navigable && index > 0,
    }))
    .join('\n');
  const controls = navigable ? `\n${buildControls(pages)}` : '';
  const script = navigable ? `\n<script>\n${preset === 'scroll' ? SCROLL_SCRIPT : PPT_SCRIPT}\n</script>` : '';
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
<body class="pub-export pub-preset-${preset}">
<main class="pub-stage" data-pub-stage>
${pagesHtml}
</main>${controls}${script}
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
  return `\n  <nav class="pub-nav" aria-label="翻页">${prev}<span class="pub-nav-counter">${counter}</span>${next}</nav>`;
}

function multiFilePage(project: ProjectDocument, preset: HtmlLogicPreset, scope: PreviewScope, index: number): string {
  const pages = project.pages;
  const page = pages[index];
  const links = pageLinks(pages, index);
  const body = renderPublishPage(page, index, pages.length, scope, { footer: multiFilePageNav(pages, index, links) });
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(page.title)} · ${escapeHtml(project.name)}</title>
<link rel="stylesheet" href="${links.assetPrefix}assets/style.css" />
</head>
<body class="pub-export pub-preset-${preset}">
<main class="pub-stage" data-pub-stage>
${body}
</main>
<script src="${links.assetPrefix}assets/publish.js"></script>
</body>
</html>
`;
}

function multiFileOutput(project: ProjectDocument, preset: HtmlLogicPreset, scope: PreviewScope): ProjectFile[] {
  const pages = project.pages;
  const files: ProjectFile[] = [];
  pages.forEach((page, index) => {
    const path = index === 0 ? 'index.html' : `pages/${publishPageFilename(page, index)}`;
    files.push({ path, content: multiFilePage(project, preset, scope, index) });
  });
  files.push({ path: 'assets/style.css', content: publishCss() });
  files.push({ path: 'assets/publish.js', content: MULTI_FILE_SCRIPT });
  return files;
}

/**
 * 将项目文档发布为 HTML 成品：
 * - 自动判定层级（interactive / three / multipage）
 * - single-file：单 HTML（内联样式与翻页脚本，逻辑预设 ppt / scroll / plain）
 * - multi-file：index.html + pages/*.html + assets/style.css + assets/publish.js，链接翻页、脱 JS 可用
 */
export function publishHtml(project: ProjectDocument, options: HtmlPublishOptions = {}): HtmlPublishResult {
  const tier = resolveHtmlPublishTier(project);
  const format: HtmlPublishFormat = options.format || 'single-file';
  const preset: HtmlLogicPreset = options.preset || defaultPresetFor(tier);
  const scope: PreviewScope = project.variables || {};
  const files: ProjectFile[] = format === 'multi-file'
    ? multiFileOutput(project, preset, scope)
    : [{ path: 'index.html', content: singleFileHtml(project, tier, preset, scope) }];
  return {
    tier,
    format,
    preset,
    entry: files[0].path,
    pageCount: project.pages.length,
    files,
    totalBytes: files.reduce((sum, file) => sum + utf8Bytes(file.content), 0),
  };
}

/** 打印 / PDF 源样式：每张幻灯片独立分页，去掉屏幕阴影与页面背景；仅 @media print 生效，屏幕成品不受影响。 */
const PDF_PRINT_CSS = `@media print {
  body.pub-export { background: #fff; }
  .pub-stage { min-height: 0; }
  .pub-page { min-height: 0; padding: 0 0 18px; align-items: flex-start; break-after: page; page-break-after: always; }
  .pub-page:last-of-type { break-after: auto; page-break-after: auto; padding-bottom: 0; }
  .pub-sheet { width: 100%; min-height: 0; padding: 28px 32px; border: 1px solid #d9e1ee; border-radius: 10px; box-shadow: none; }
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
