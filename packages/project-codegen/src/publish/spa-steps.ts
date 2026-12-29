import type { PageDocument, ProjectDocument } from '@web3d/project-model';
import { blockSummary } from '@web3d/project-model';
import { escapeHtml } from '../emit/common/text.ts';

export interface SpaStepDescriptor {
  step: number;
  id: string;
  title: string;
  blockCount: number;
  summary: string;
}

/** 把 SPA 的页面按顺序展开为「一步一步」的步骤清单。 */
export function spaStepDescriptors(project: ProjectDocument): SpaStepDescriptor[] {
  return project.pages.map((page: PageDocument, index: number) => ({
    step: index + 1,
    id: page.id,
    title: page.title || `步骤 ${index + 1}`,
    blockCount: page.blocks.length,
    summary: page.blocks.slice(0, 3).map(blockSummary).filter(Boolean).join(' · '),
  }));
}

/** SPA 成品的单文件逐步导航 + 树形大纲脚本（上一步 / 下一步 / 页码跳转 / 树形展开 / 方向键）。 */
export const SPA_STEP_SCRIPT = `(function () {
  var steps = Array.prototype.slice.call(document.querySelectorAll('[data-spa-step]'));
  if (steps.length < 2) return;
  var current = 0;
  var bar = document.createElement('nav');
  bar.className = 'spa-step-nav';
  bar.setAttribute('aria-label', 'SPA 步骤导航');
  var options = steps.map(function (el, i) {
    return '<option value="' + i + '">' + (i + 1) + '. ' + (el.getAttribute('data-title') || '步骤 ' + (i + 1)) + '</option>';
  }).join('');
  bar.innerHTML = '<button type="button" data-spa-prev>← 上一步</button>'
    + '<span class="spa-step-counter"></span>'
    + '<button type="button" data-spa-next>下一步 →</button>'
    + '<label class="spa-step-jump">跳转 <select data-spa-jump aria-label="跳转到指定步骤">' + options + '</select></label>'
    + '<button type="button" data-spa-list>步骤清单</button>';
  document.body.appendChild(bar);
  var list = document.createElement('aside');
  list.className = 'spa-step-list';
  list.hidden = true;
  list.innerHTML = steps.map(function (el, i) {
    return '<button type="button" data-spa-jump="' + i + '">' + (i + 1) + '. ' + (el.getAttribute('data-title') || '步骤 ' + (i + 1)) + '</button>';
  }).join('');
  document.body.appendChild(list);
  var tree = document.querySelector('[data-spa-tree]');
  var jump = bar.querySelector('select[data-spa-jump]');
  function show(index) {
    current = Math.max(0, Math.min(steps.length - 1, index));
    steps.forEach(function (el, i) { el.hidden = i !== current; });
    var counter = bar.querySelector('.spa-step-counter');
    if (counter) counter.textContent = '步骤 ' + (current + 1) + ' / ' + steps.length;
    var prev = bar.querySelector('[data-spa-prev]');
    var next = bar.querySelector('[data-spa-next]');
    if (prev) prev.disabled = current === 0;
    if (next) next.disabled = current === steps.length - 1;
    if (jump) jump.value = String(current);
    if (tree) {
      tree.querySelectorAll('[data-spa-tree-node]').forEach(function (node, i) {
        node.classList.toggle('active', i === current);
        if (i === current) node.setAttribute('aria-current', 'true');
        else node.removeAttribute('aria-current');
      });
    }
    if (location.hash !== '#' + (current + 1)) history.replaceState(null, '', '#' + (current + 1));
  }
  bar.addEventListener('click', function (event) {
    var el = event.target;
    if (!el || !el.hasAttribute) return;
    if (el.hasAttribute('data-spa-prev')) show(current - 1);
    else if (el.hasAttribute('data-spa-next')) show(current + 1);
    else if (el.hasAttribute('data-spa-list')) list.hidden = !list.hidden;
  });
  if (jump) jump.addEventListener('change', function () { show(Number(jump.value)); });
  list.addEventListener('click', function (event) {
    var el = event.target;
    if (el && el.hasAttribute && el.hasAttribute('data-spa-jump')) {
      show(Number(el.getAttribute('data-spa-jump')));
      list.hidden = true;
    }
  });
  if (tree) {
    tree.addEventListener('click', function (event) {
      var el = event.target;
      if (!el || !el.hasAttribute) return;
      if (el.hasAttribute('data-spa-tree-expand')) {
        var id = el.getAttribute('data-spa-tree-expand');
        var detail = tree.querySelector('[data-spa-tree-detail="' + id + '"]');
        var open = el.getAttribute('aria-expanded') !== 'true';
        el.setAttribute('aria-expanded', open ? 'true' : 'false');
        el.textContent = open ? '▾' : '▸';
        if (detail) detail.hidden = !open;
        return;
      }
      if (el.hasAttribute('data-spa-expand-all') || el.hasAttribute('data-spa-collapse-all')) {
        var expand = el.hasAttribute('data-spa-expand-all');
        tree.querySelectorAll('[data-spa-tree-expand]').forEach(function (btn) {
          btn.setAttribute('aria-expanded', expand ? 'true' : 'false');
          btn.textContent = expand ? '▾' : '▸';
        });
        tree.querySelectorAll('[data-spa-tree-detail]').forEach(function (detail) { detail.hidden = !expand; });
        return;
      }
      var jumpBtn = el.closest ? el.closest('[data-spa-jump]') : null;
      if (jumpBtn) show(Number(jumpBtn.getAttribute('data-spa-jump')));
    });
  }
  document.addEventListener('keydown', function (event) {
    if (event.target && /INPUT|TEXTAREA|SELECT/.test(event.target.tagName || '')) return;
    if (event.key === 'ArrowRight') show(current + 1);
    else if (event.key === 'ArrowLeft') show(current - 1);
  });
  show(Math.max(0, (parseInt((location.hash || '#1').slice(1), 10) || 1) - 1));
})();`;

export const SPA_STEP_CSS = `.spa-step-nav { position: fixed; right: 16px; bottom: 16px; z-index: 200; display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 999px; background: rgba(15, 23, 42, 0.92); color: #fff; box-shadow: 0 10px 30px rgba(0,0,0,0.3); font-size: 12px; }
.spa-step-nav button { border: 1px solid rgba(255,255,255,0.25); background: transparent; color: #fff; border-radius: 999px; padding: 4px 10px; cursor: pointer; font: inherit; }
.spa-step-nav button:disabled { opacity: 0.4; cursor: not-allowed; }
.spa-step-counter { min-width: 80px; text-align: center; }
.spa-step-jump { display: inline-flex; align-items: center; gap: 4px; }
.spa-step-jump select { max-width: 180px; border: 1px solid rgba(255,255,255,0.28); border-radius: 999px; background: #1e293b; color: #fff; padding: 4px 8px; font: inherit; cursor: pointer; }
.spa-step-list { position: fixed; right: 16px; bottom: 66px; z-index: 201; display: flex; flex-direction: column; gap: 4px; max-height: 50vh; overflow: auto; padding: 10px; border-radius: 10px; background: #fff; border: 1px solid #d9e1ee; box-shadow: 0 12px 32px rgba(0,0,0,0.2); }
.spa-step-list[hidden] { display: none; }
.spa-step-list button { border: none; background: transparent; text-align: left; padding: 5px 8px; border-radius: 5px; cursor: pointer; font: 12px/1.4 inherit; color: #1c2433; }
.spa-step-list button:hover { background: #eef4ff; }
.spa-steps-overview { position: fixed; left: 16px; bottom: 16px; z-index: 199; width: min(280px, calc(100vw - 32px)); max-height: 60vh; overflow: auto; padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,0.96); border: 1px solid #d9e1ee; box-shadow: 0 12px 32px rgba(31,45,77,0.18); font-size: 12px; color: #1c2433; }
.spa-tree-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.spa-tree-title { font-weight: 600; letter-spacing: 0.04em; }
.spa-tree-tools { display: flex; gap: 4px; }
.spa-tree-tools button { border: 1px solid #d9e1ee; background: #fff; color: #55627a; border-radius: 6px; padding: 2px 6px; font: inherit; font-size: 11px; cursor: pointer; }
.spa-tree-children { list-style: none; margin: 0; padding: 0; }
.spa-tree-node { border-left: 2px solid transparent; padding-left: 4px; }
.spa-tree-node.active { border-left-color: #2563eb; }
.spa-tree-row { display: flex; align-items: center; gap: 4px; }
.spa-tree-expand, .spa-tree-page-link { border: none; background: transparent; color: inherit; cursor: pointer; font: inherit; text-align: left; }
.spa-tree-expand { width: 18px; color: #64748b; flex: 0 0 auto; }
.spa-tree-page-link { flex: 1; padding: 3px 4px; border-radius: 5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.spa-tree-node.active .spa-tree-page-link { background: #eef4ff; color: #1d4ed8; font-weight: 600; }
.spa-tree-detail { list-style: none; margin: 2px 0 4px 20px; padding: 0 0 0 8px; border-left: 1px dashed #cbd5e1; color: #55627a; }
.spa-tree-detail[hidden] { display: none; }
.spa-tree-detail li { padding: 2px 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media print { .spa-steps-overview, .spa-step-nav, .spa-step-list { display: none !important; } }`;

/** 生成 SPA 树形大纲 HTML（项目 → 页面/步骤 → 内容块，可逐层展开并点击跳转）。 */
export function renderSpaStepOverview(project: ProjectDocument): string {
  const steps = spaStepDescriptors(project);
  const nodes = project.pages.map((page, index) => {
    const step = steps[index];
    const detail = page.blocks.length
      ? `<ul class="spa-tree-detail" data-spa-tree-detail="${escapeHtml(page.id)}" hidden>${page.blocks.map((block) => (
        `<li title="${escapeHtml(blockSummary(block))}">· ${escapeHtml(blockSummary(block))}</li>`
      )).join('')}</ul>`
      : `<ul class="spa-tree-detail" data-spa-tree-detail="${escapeHtml(page.id)}" hidden><li>（空白步骤）</li></ul>`;
    return `<li class="spa-tree-node" data-spa-tree-node="${index}">
      <div class="spa-tree-row">
        <button type="button" class="spa-tree-expand" data-spa-tree-expand="${escapeHtml(page.id)}" aria-expanded="false" aria-label="展开第 ${step.step} 步的内容">▸</button>
        <button type="button" class="spa-tree-page-link" data-spa-jump="${index}" title="${escapeHtml(step.title)}">${escapeHtml(`${step.step}. ${step.title}`)}</button>
      </div>${detail}
    </li>`;
  }).join('\n');
  return `<nav class="spa-steps-overview" data-spa-tree aria-label="SPA 树形大纲">
  <div class="spa-tree-head"><span class="spa-tree-title">▤ ${escapeHtml(project.name)} · ${steps.length} 步</span>
    <span class="spa-tree-tools"><button type="button" data-spa-expand-all>全部展开</button><button type="button" data-spa-collapse-all>全部收起</button></span>
  </div>
  <ul class="spa-tree-children">${nodes}</ul>
</nav>`;
}
