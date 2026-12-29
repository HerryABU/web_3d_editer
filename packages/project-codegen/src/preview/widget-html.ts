import type { WidgetBlock } from '@web3d/project-model';
import { escapeHtml } from '../emit/common/text.ts';
import type { PreviewScope } from './block-html.ts';

const TONES = ['info', 'success', 'warn'] as const;

function toneOf(value: unknown): string {
  return TONES.includes(value as (typeof TONES)[number]) ? String(value) : 'info';
}

function safeImageSrc(src: string): string {
  const trimmed = src.trim();
  if (/^(https?:\/\/|data:image\/|\.{0,2}\/)/i.test(trimmed)) return escapeHtml(trimmed);
  return '';
}

/** 渲染内置 HTML/JS/CSS 组件为语义化静态 HTML；交互由 widgets-script 接管。 */
export function renderWidgetHtml(block: WidgetBlock, scope: PreviewScope = {}): string {
  const label = escapeHtml(block.label || '');
  const detail = escapeHtml(block.detail || '');
  const text = escapeHtml(block.text || '');
  const varName = escapeHtml(block.variable || '');
  const tone = toneOf(block.tone);

  switch (block.type) {
    case 'dialog': {
      const open = escapeHtml(block.openLabel || block.label || '打开对话框');
      return `<div class="blk-widget blk-dialog" data-widget="dialog">`
        + `<button type="button" class="blk-dialog-open" data-widget-action="dialog-open">${open}</button>`
        + `<div class="blk-dialog-backdrop" data-widget-action="dialog-backdrop" hidden>`
        + `<div class="blk-dialog-box" role="dialog" aria-modal="true" aria-label="${label}">`
        + `<h3>${label || '对话框'}</h3><p>${detail || text}</p>`
        + `<button type="button" data-widget-action="dialog-close">关闭</button>`
        + `</div></div></div>`;
    }
    case 'tabs': {
      const entries = block.items.map((item, index) => {
        const [title, ...body] = item.split('|');
        return { title: title.trim() || `标签 ${index + 1}`, body: body.join('|').trim() };
      });
      const head = entries.map((entry, index) => `<button type="button" class="blk-tab-btn${index === 0 ? ' active' : ''}" data-tab-index="${index}">${escapeHtml(entry.title)}</button>`).join('');
      const body = entries.map((entry, index) => `<div class="blk-tab-panel" data-tab-panel="${index}"${index === 0 ? '' : ' hidden'}>${escapeHtml(entry.body)}</div>`).join('');
      return `<div class="blk-widget blk-tabs" data-widget="tabs"><div class="blk-tabs-head">${head}</div><div class="blk-tabs-body">${body}</div></div>`;
    }
    case 'accordion': {
      const items = block.items.map((item) => {
        const [title, ...body] = item.split('|');
        return `<details class="blk-acc-item"><summary>${escapeHtml(title.trim() || '折叠项')}</summary><p>${escapeHtml(body.join('|').trim())}</p></details>`;
      }).join('');
      return `<div class="blk-widget blk-accordion" data-widget="accordion">${items || `<details><summary>${label || '折叠项'}</summary><p>${detail}</p></details>`}</div>`;
    }
    case 'table': {
      const rows = block.items.filter((line) => line.trim()).map((line) => line.split('|').map((cell) => escapeHtml(cell.trim())));
      if (!rows.length) return `<table class="blk-widget blk-table" data-widget="table"><caption>${label}</caption></table>`;
      const [header, ...body] = rows;
      const thead = `<thead><tr>${header.map((cell) => `<th>${cell}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${body.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody>`;
      return `<table class="blk-widget blk-table" data-widget="table">${label ? `<caption>${label}</caption>` : ''}${thead}${tbody}</table>`;
    }
    case 'radio': {
      const options = block.items.filter((line) => line.trim());
      const value = scope[block.variable || ''];
      const inputs = options.map((option, index) => {
        const escaped = escapeHtml(option);
        const checked = (typeof value === 'number' ? value === index : value === option) ? ' checked' : '';
        return `<label class="blk-radio-item"><input type="radio" name="blk-radio-${escapeHtml(block.id)}" value="${escaped}"${varName ? ` data-control-var="${varName}"` : ''}${checked} /><span>${escaped}</span></label>`;
      }).join('');
      return `<div class="blk-widget blk-radio" data-widget="radio">${label ? `<div class="blk-widget-label">${label}</div>` : ''}${inputs}</div>`;
    }
    case 'textarea': {
      const value = block.variable && scope[block.variable] !== undefined ? String(scope[block.variable]) : text;
      return `<label class="blk-widget blk-textarea" data-widget="textarea">${label ? `<span class="blk-widget-label">${label}</span>` : ''}`
        + `<textarea${varName ? ` data-control-var="${varName}"` : ''}>${escapeHtml(value)}</textarea></label>`;
    }
    case 'progress': {
      const raw = block.variable && scope[block.variable] !== undefined ? Number(scope[block.variable]) : Number(block.value ?? 0);
      const value = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
      return `<div class="blk-widget blk-progress" data-widget="progress">${label ? `<div class="blk-widget-label">${label}</div>` : ''}`
        + `<progress max="100" value="${value}"${varName ? ` data-widget-progress="${varName}"` : ''}>${value}%</progress>`
        + `<output>${value}%</output></div>`;
    }
    case 'alert':
      return `<div class="blk-widget blk-alert tone-${tone}" data-widget="alert" role="status">${label ? `<strong>${label}</strong>` : ''}<span>${text}</span></div>`;
    case 'card':
      return `<div class="blk-widget blk-card tone-${tone}" data-widget="card"><h3>${label || '卡片'}</h3><p>${detail || text}</p></div>`;
    case 'badge':
      return `<span class="blk-widget blk-badge tone-${tone}" data-widget="badge">${label || text}</span>`;
    case 'tooltip':
      return `<span class="blk-widget blk-tooltip" data-widget="tooltip" tabindex="0">${label || '提示'}<span class="blk-tooltip-body" role="tooltip">${detail || text}</span></span>`;
    case 'image': {
      const src = safeImageSrc(block.src || '');
      if (!src) return `<div class="blk-widget blk-image is-empty" data-widget="image">${label || '未设置图片地址'}</div>`;
      return `<figure class="blk-widget blk-image" data-widget="image"><img src="${src}" alt="${label}" />${label ? `<figcaption>${label}</figcaption>` : ''}</figure>`;
    }
  }
}
