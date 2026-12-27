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

/** SPA 成品的单文件逐步导航脚本（上一步 / 下一步 / 步骤清单 / 方向键）。 */
export const SPA_STEP_SCRIPT = `(function () {
  var steps = Array.prototype.slice.call(document.querySelectorAll('[data-spa-step]'));
  if (steps.length < 2) return;
  var current = 0;
  var bar = document.createElement('nav');
  bar.className = 'spa-step-nav';
  bar.setAttribute('aria-label', 'SPA 步骤导航');
  bar.innerHTML = '<button type="button" data-spa-prev>← 上一步</button>'
    + '<span class="spa-step-counter"></span>'
    + '<button type="button" data-spa-next>下一步 →</button>'
    + '<button type="button" data-spa-list>步骤清单</button>';
  document.body.appendChild(bar);
  var list = document.createElement('aside');
  list.className = 'spa-step-list';
  list.hidden = true;
  list.innerHTML = steps.map(function (el, i) {
    return '<button type="button" data-spa-jump="' + i + '">' + (i + 1) + '. ' + (el.getAttribute('data-title') || '步骤 ' + (i + 1)) + '</button>';
  }).join('');
  document.body.appendChild(list);
  function show(index) {
    current = Math.max(0, Math.min(steps.length - 1, index));
    steps.forEach(function (el, i) { el.hidden = i !== current; });
    var counter = bar.querySelector('.spa-step-counter');
    if (counter) counter.textContent = '步骤 ' + (current + 1) + ' / ' + steps.length;
    var prev = bar.querySelector('[data-spa-prev]');
    var next = bar.querySelector('[data-spa-next]');
    if (prev) prev.disabled = current === 0;
    if (next) next.disabled = current === steps.length - 1;
    if (location.hash !== '#' + (current + 1)) history.replaceState(null, '', '#' + (current + 1));
  }
  bar.addEventListener('click', function (event) {
    var el = event.target;
    if (!el || !el.hasAttribute) return;
    if (el.hasAttribute('data-spa-prev')) show(current - 1);
    else if (el.hasAttribute('data-spa-next')) show(current + 1);
    else if (el.hasAttribute('data-spa-list')) list.hidden = !list.hidden;
  });
  list.addEventListener('click', function (event) {
    var el = event.target;
    if (el && el.hasAttribute && el.hasAttribute('data-spa-jump')) {
      show(Number(el.getAttribute('data-spa-jump')));
      list.hidden = true;
    }
  });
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
.spa-step-list { position: fixed; right: 16px; bottom: 66px; z-index: 201; display: flex; flex-direction: column; gap: 4px; max-height: 50vh; overflow: auto; padding: 10px; border-radius: 10px; background: #fff; border: 1px solid #d9e1ee; box-shadow: 0 12px 32px rgba(0,0,0,0.2); }
.spa-step-list[hidden] { display: none; }
.spa-step-list button { border: none; background: transparent; text-align: left; padding: 5px 8px; border-radius: 5px; cursor: pointer; font: 12px/1.4 inherit; color: #1c2433; }
.spa-step-list button:hover { background: #eef4ff; }`;

/** 生成 SPA 步骤清单 HTML（用于单文件顶部步骤总览）。 */
export function renderSpaStepOverview(project: ProjectDocument): string {
  const steps = spaStepDescriptors(project);
  return `<nav class="spa-steps-overview" aria-label="SPA 步骤总览">${steps.map((step) => (
    `<span data-spa-step-item="${step.step}">${escapeHtml(`${step.step}. ${step.title}`)}</span>`
  )).join('')}</nav>`;
}
