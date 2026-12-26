import type { PageDocument, ProjectDocument } from '@web3d/project-model';
import { escapeHtml } from '../emit/common/text.ts';
import { dynamicBlockCss } from '../emit/common/block-styles.ts';
import { renderBlocksHtml } from './block-html.ts';

const BLOCK_CSS = `#studio-overlay .so-blocks { display: flex; flex-wrap: wrap; gap: 10px 14px; align-items: flex-start; width: 100%; margin-top: 14px; }
#studio-overlay .blk-heading { flex: 1 1 100%; margin: 4px 0 0; line-height: 1.25; letter-spacing: -0.01em; }
#studio-overlay .blk-heading.level-1 { font-size: 32px; }
#studio-overlay .blk-heading.level-2 { font-size: 24px; }
#studio-overlay .blk-heading.level-3 { font-size: 18px; }
#studio-overlay .blk-paragraph { flex: 1 1 100%; margin: 0; line-height: 1.7; font-size: 14px; color: #c9d6ee; }
#studio-overlay .blk-bullets { flex: 1 1 100%; margin: 0; padding-left: 20px; line-height: 1.8; font-size: 14px; color: #c9d6ee; }
#studio-overlay .blk-bullets li::marker { color: #4c8dff; }
#studio-overlay .blk-callout { flex: 1 1 100%; padding: 10px 13px; border-radius: 10px; border-left: 4px solid #4c8dff; background: rgba(76, 141, 255, 0.14); line-height: 1.6; font-size: 13px; }
#studio-overlay .blk-callout.tone-success { border-left-color: #3fc77a; background: rgba(63, 199, 122, 0.14); }
#studio-overlay .blk-callout.tone-warn { border-left-color: #f59e0b; background: rgba(245, 158, 11, 0.14); }
#studio-overlay .blk-stat { flex: 0 1 auto; min-width: 104px; display: flex; flex-direction: column; gap: 3px; padding: 9px 13px; border-radius: 10px; background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12); }
#studio-overlay .blk-stat span { font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; color: #9fb0d0; }
#studio-overlay .blk-stat strong { font-size: 20px; line-height: 1.2; }
#studio-overlay .blk-button { flex: 0 0 auto; cursor: pointer; border: none; border-radius: 999px; padding: 9px 20px; font-weight: 600; background: #2f6fe4; color: #fff; font: inherit; }
#studio-overlay .blk-button:hover { filter: brightness(1.12); }`;

const PROJECT_CSS = `#studio-overlay { position: fixed; inset: 0; z-index: 2; pointer-events: none; font-family: 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif; color: #e8eefc; }
#studio-overlay .so-project { height: 100%; display: flex; flex-direction: column; background: linear-gradient(120deg, rgba(8, 12, 24, 0.86), rgba(8, 12, 24, 0.35)); pointer-events: auto; }
#studio-overlay .so-nav { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; padding: 14px 26px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); backdrop-filter: blur(10px); }
#studio-overlay .so-brand { font-weight: 800; letter-spacing: 0.08em; color: #7aa2f7; }
#studio-overlay .so-tabs { display: flex; gap: 8px; flex-wrap: wrap; }
#studio-overlay .so-tabs button { border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.04); color: #c7d4ee; border-radius: 999px; padding: 5px 13px; cursor: pointer; font: inherit; }
#studio-overlay .so-tabs button.active { background: #2f6fe4; border-color: #2f6fe4; color: #fff; }
#studio-overlay .so-stage { flex: 1; display: flex; align-items: center; justify-content: center; padding: 30px 22px; min-height: 0; overflow: auto; }
${dynamicBlockCss('#studio-overlay')}
#studio-overlay .so-page { width: min(760px, 100%); padding: 30px 34px; border-radius: 20px; background: rgba(13, 18, 34, 0.82); border: 1px solid rgba(255, 255, 255, 0.12); box-shadow: 0 30px 80px rgba(0, 0, 0, 0.45); backdrop-filter: blur(12px); }
#studio-overlay .so-eyebrow { margin: 0 0 8px; font-size: 11px; letter-spacing: 0.18em; color: #7aa2f7; }
#studio-overlay .so-page h1 { margin: 0 0 6px; font-size: 32px; line-height: 1.2; }
#studio-overlay .so-subtitle { margin: 0; color: #9fb0d0; font-size: 14px; }
#studio-overlay .so-pager { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 26px; border-top: 1px solid rgba(255, 255, 255, 0.08); color: #9fb0d0; font-size: 12px; backdrop-filter: blur(8px); }
#studio-overlay .so-pager button { border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(255, 255, 255, 0.06); color: #e8eefc; border-radius: 999px; padding: 6px 15px; cursor: pointer; font: inherit; }
#studio-overlay .so-pager button:disabled { opacity: 0.35; cursor: not-allowed; }`;

const DEMO_CSS = `#studio-overlay { position: fixed; inset: 0; z-index: 2; pointer-events: none; font-family: 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif; color: #eef3ff; display: flex; align-items: center; padding: 6vw; }
#studio-overlay .so-demo-hero { pointer-events: auto; width: min(620px, 100%); padding: 30px 34px; border-radius: 24px; background: rgba(8, 12, 24, 0.76); border: 1px solid rgba(255, 255, 255, 0.12); backdrop-filter: blur(14px); box-shadow: 0 30px 80px rgba(0, 0, 0, 0.5); }
#studio-overlay .so-brand { margin: 0 0 10px; color: #7aa2f7; font-weight: 700; letter-spacing: 0.16em; font-size: 11px; text-transform: uppercase; }
#studio-overlay .so-demo-hero h1 { margin: 0 0 6px; font-size: clamp(26px, 4vw, 42px); line-height: 1.15; }
#studio-overlay .so-subtitle { margin: 0; color: #a8b8d8; font-size: 15px; }
#studio-overlay .so-hint { margin: 14px 0 0; color: #7fe0a8; font-size: 13px; }
#studio-overlay .so-corner { position: fixed; right: 22px; bottom: 18px; font-size: 11px; letter-spacing: 0.16em; color: rgba(255, 255, 255, 0.45); }`;

const PAGER_SCRIPT = `<script>
(function () {
  var root = document.getElementById('studio-overlay');
  if (!root) return;
  var pages = Array.prototype.slice.call(root.querySelectorAll('.so-page'));
  var tabs = Array.prototype.slice.call(root.querySelectorAll('[data-page]'));
  var prev = root.querySelector('[data-nav="prev"]');
  var next = root.querySelector('[data-nav="next"]');
  var caption = root.querySelector('[data-role="caption"]');
  var index = 0;
  function show(target) {
    if (!pages.length) return;
    index = Math.max(0, Math.min(pages.length - 1, target));
    pages.forEach(function (el, i) { el.hidden = i !== index; });
    tabs.forEach(function (el, i) { el.classList.toggle('active', i === index); });
    if (caption) caption.textContent = pages[index].dataset.title || '';
    if (prev) prev.disabled = index === 0;
    if (next) next.disabled = index === pages.length - 1;
  }
  root.addEventListener('click', function (event) {
    var el = event.target && event.target.closest ? event.target.closest('[data-nav],[data-page],[data-action]') : null;
    if (!el) return;
    if (el.dataset.nav === 'prev') show(index - 1);
    else if (el.dataset.nav === 'next') show(index + 1);
    else if (el.dataset.page !== undefined) show(Number(el.dataset.page));
    else if (el.dataset.action === 'next') show(index + 1);
    else if (el.dataset.action === 'prev') show(index - 1);
    else if (el.dataset.action === 'restart') show(0);
    else if (el.dataset.action === 'jump' && el.dataset.target) {
      var found = -1;
      pages.forEach(function (page, i) { if (page.dataset.pageId === el.dataset.target) found = i; });
      if (found >= 0) show(found);
    }
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowRight') show(index + 1);
    if (event.key === 'ArrowLeft') show(index - 1);
  });
  show(0);
})();
</script>`;

const DEMO_SCRIPT = `<script>
(function () {
  var root = document.getElementById('studio-overlay');
  if (!root) return;
  var hint = root.querySelector('[data-role="hint"]');
  var hero = root.querySelector('.so-demo-hero');
  root.addEventListener('click', function (event) {
    var el = event.target && event.target.closest ? event.target.closest('[data-action]') : null;
    if (!el || !hint) return;
    if (el.dataset.action === 'restart') {
      hint.textContent = '演示已重新播放';
      if (hero) { hero.style.animation = 'none'; void hero.offsetWidth; hero.style.animation = ''; }
    } else {
      hint.textContent = '已触发动作：' + el.dataset.action;
    }
  });
})();
</script>`;

function renderProjectOverlay(project: ProjectDocument): string {
  const scope = project.variables || {};
  const total = project.pages.length;
  const tabs = project.pages.map((page, index) => (
    `<button data-page="${index}" class="${index === 0 ? 'active' : ''}">${escapeHtml(page.title)}</button>`
  )).join('');
  const pages = project.pages.map((page: PageDocument, index) => (
    `<article class="so-page" data-page-id="${escapeHtml(page.id)}" data-title="${escapeHtml(page.title)}"${index === 0 ? '' : ' hidden'}>
  <p class="so-eyebrow">${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}</p>
  <h1>${escapeHtml(page.title)}</h1>
  ${page.subtitle ? `<p class="so-subtitle">${escapeHtml(page.subtitle)}</p>` : ''}
  ${page.blocks.length ? `<div class="so-blocks">${renderBlocksHtml(page.blocks, scope)}</div>` : ''}
</article>`
  )).join('\n');
  const caption = escapeHtml(project.pages[0]?.title || '');
  return `<div id="studio-overlay">
<style>
${BLOCK_CSS}
${PROJECT_CSS}
</style>
<section class="so-project">
  <header class="so-nav">
    <span class="so-brand">${escapeHtml(project.name)}</span>
    <nav class="so-tabs">${tabs}</nav>
  </header>
  <main class="so-stage"><div class="so-pages">
${pages}
  </div></main>
  <footer class="so-pager">
    <button data-nav="prev" disabled>上一页</button>
    <span data-role="caption">${caption}</span>
    <button data-nav="next"${total <= 1 ? ' disabled' : ''}>下一页</button>
  </footer>
</section>
${PAGER_SCRIPT}
</div>`;
}

function renderDemoOverlay(project: ProjectDocument): string {
  const scope = project.variables || {};
  const page = project.pages[0];
  if (!page) return '<div id="studio-overlay"></div>';
  return `<div id="studio-overlay">
<style>
${BLOCK_CSS}
${DEMO_CSS}
</style>
<section class="so-demo-hero">
  <p class="so-brand">${escapeHtml(project.name)}</p>
  <h1>${escapeHtml(page.title)}</h1>
  ${page.subtitle ? `<p class="so-subtitle">${escapeHtml(page.subtitle)}</p>` : ''}
  ${page.blocks.length ? `<div class="so-blocks">${renderBlocksHtml(page.blocks, scope)}</div>` : ''}
  <p class="so-hint" data-role="hint"></p>
</section>
<div class="so-corner">3D DEMO · ${escapeHtml(project.framework.toUpperCase())}</div>
${DEMO_SCRIPT}
</div>`;
}

/**
 * 项目 / 小演示模式的编辑器预览叠加层：在 3D 场景画布之上渲染页面文本与导航。
 * 仅用于编辑器内 Play 预览（与独立生成的 React/Vue 项目互补）。
 */
export function renderPagesOverlayHtml(project: ProjectDocument): string {
  return project.mode === 'project' ? renderProjectOverlay(project) : renderDemoOverlay(project);
}
