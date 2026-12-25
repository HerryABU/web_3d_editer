import type { PageDocument, ProjectDocument, TextBlock } from '@web3d/project-model';
import { buildStyles } from '../emit/common/styles.ts';
import { escapeHtml } from '../emit/common/text.ts';

function renderBlock(block: TextBlock): string {
  switch (block.type) {
    case 'heading':
      return `<h2 class="blk-heading level-${block.level}">${escapeHtml(block.text)}</h2>`;
    case 'paragraph':
      return `<p class="blk-paragraph">${escapeHtml(block.text)}</p>`;
    case 'bullets':
      return `<ul class="blk-bullets">${block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
    case 'callout':
      return `<div class="blk-callout tone-${block.tone}">${escapeHtml(block.text)}</div>`;
    case 'stat':
      return `<div class="blk-stat"><span>${escapeHtml(block.label)}</span><strong>${escapeHtml(block.value)}</strong></div>`;
    case 'button':
      return `<button class="blk-button" data-action="${block.action}" data-target="${escapeHtml(block.targetPageId || '')}">${escapeHtml(block.label)}</button>`;
  }
}

function renderSlide(page: PageDocument, index: number, total: number): string {
  const counter = `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
  return `<article class="slide-sheet" data-page-id="${escapeHtml(page.id)}" data-index="${index}"${index === 0 ? '' : ' hidden'}>
  <p class="eyebrow">SLIDE ${String(index + 1).padStart(2, '0')}</p>
  <h1>${escapeHtml(page.title)}</h1>
  ${page.subtitle ? `<p class="subtitle">${escapeHtml(page.subtitle)}</p>` : ''}
  <div class="blocks">${page.blocks.map(renderBlock).join('')}</div>
  <p class="eyebrow" data-role="counter" style="margin-top:auto;padding-top:16px;color:#94a3b8">${counter}</p>
</article>`;
}

const PREVIEW_SCRIPT = `
(function () {
  var slides = Array.prototype.slice.call(document.querySelectorAll('.slide-sheet'));
  var dots = Array.prototype.slice.call(document.querySelectorAll('.slide-dots i'));
  var index = 0;
  function show(next) {
    if (!slides.length) return;
    index = Math.max(0, Math.min(slides.length - 1, next));
    slides.forEach(function (el, i) { el.hidden = i !== index; });
    dots.forEach(function (el, i) { el.classList.toggle('active', i === index); });
    var counter = document.getElementById('preview-counter');
    if (counter) counter.textContent = String(index + 1).padStart(2, '0') + ' / ' + String(slides.length).padStart(2, '0');
  }
  document.addEventListener('click', function (event) {
    var el = event.target;
    if (!el || !el.dataset) return;
    if (el.dataset.action === 'next') show(index + 1);
    else if (el.dataset.action === 'prev') show(index - 1);
    else if (el.dataset.action === 'restart') show(0);
    else if (el.dataset.action === 'jump' && el.dataset.target) {
      for (var i = 0; i < slides.length; i += 1) {
        if (slides[i].dataset.pageId === el.dataset.target) { show(i); break; }
      }
    }
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowRight') show(index + 1);
    if (event.key === 'ArrowLeft') show(index - 1);
  });
  show(0);
})();
`;

/**
 * 文档 · 幻灯片模式的静态预览页（不依赖框架与外部资源），
 * 用于编辑器内 Play 直接查看幻灯片效果；所有用户文本均已 HTML 转义。
 */
export function renderDocumentPreviewHtml(project: ProjectDocument): string {
  const slides = project.pages.map((page, index) => renderSlide(page, index, project.pages.length)).join('\n');
  const dots = project.pages.map((page, index) => `<i class="${index === 0 ? 'active' : ''}"></i>`).join('');
  const counter = `01 / ${String(project.pages.length).padStart(2, '0')}`;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(project.name)} · 文档预览</title>
<style>
${buildStyles('document')}
html, body { height: 100%; }
body { overflow: auto; }
</style>
</head>
<body>
<div class="doc-root">
  <header class="doc-header">
    <span class="doc-brand">${escapeHtml(project.name)}</span>
    <span class="doc-counter" id="preview-counter">${counter}</span>
  </header>
  <main class="slide-stage">
    <div id="slides">${slides}</div>
    <div class="slide-controls">
      <button data-action="prev">← 上一页</button>
      <div class="slide-dots">${dots}</div>
      <button data-action="next">下一页 →</button>
    </div>
  </main>
</div>
<script>${PREVIEW_SCRIPT}</script>
</body>
</html>
`;
}
