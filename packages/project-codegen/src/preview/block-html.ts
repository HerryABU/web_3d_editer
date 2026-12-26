import type { TextBlock } from '@web3d/project-model';
import { escapeHtml } from '../emit/common/text.ts';

/** 把单个文本块渲染为静态预览 HTML（所有用户文本均转义，供文档/页面/游戏预览共用）。 */
export function renderBlockHtml(block: TextBlock): string {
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
    case 'textbox':
      return `<div class="blk-textbox">${block.title ? `<strong>${escapeHtml(block.title)}</strong>` : ''}<p>${escapeHtml(block.text)}</p></div>`;
    case 'formula':
      return `<div class="blk-formula">${escapeHtml(block.source)}</div>`;
    case 'stateText':
      return `<div class="blk-state-text">${escapeHtml(block.states[0]?.text || '')}</div>`;
    case 'scene3d':
      return `<div class="blk-scene3d">${escapeHtml(block.title)}</div>`;
  }
}

export function renderBlocksHtml(blocks: TextBlock[]): string {
  return blocks.map(renderBlockHtml).join('');
}
