import { defaultBlockFrame, type PageDocument } from '@web3d/project-model';
import { escapeHtml, slugify } from '../emit/common/text.ts';
import { renderBlockHtml, renderBlocksHtml, type PreviewScope } from '../preview/block-html.ts';
import { frameToPercentStyle } from './canvas-layout.ts';

export interface PublishPageRenderOptions {
  /** 仅 single-file + ppt 预设：非当前页加 hidden，由翻页脚本切换 */
  hidden?: boolean;
  /** 追加在纸张底部的自定义 HTML（多文件模式用于放上一页/下一页链接） */
  footer?: string;
  /** 真实 3D 舞台：含 scene3d 块的页面输出 iframe 占位而不是静态立方体 */
  liveScene?: boolean;
}

/** 多文件模式下的页面文件名：01-<slug>.html（序号保证唯一，标题回退 page）。 */
export function publishPageFilename(page: PageDocument, index: number): string {
  const number = String(index + 1).padStart(2, '0');
  return `${number}-${slugify(page.title, 'page')}.html`;
}

/** 渲染单页内容（幻灯片版式 + 已转义文本块），所有用户文本均经 escapeHtml。 */
export function renderPublishPage(page: PageDocument, index: number, total: number, scope: PreviewScope, options: PublishPageRenderOptions = {}): string {
  const number = String(index + 1).padStart(2, '0');
  const counter = `${number} / ${String(total).padStart(2, '0')}`;
  const subtitle = page.subtitle ? `\n    <p class="pub-subtitle">${escapeHtml(page.subtitle)}</p>` : '';
  const hidden = options.hidden ? ' hidden' : '';
  const footer = options.footer ? `\n    ${options.footer}` : '';
  if (page.canvas?.mode === 'free') {
    const items = page.blocks.map((block, blockIndex) => {
      const frame = block.frame || defaultBlockFrame(block.type, blockIndex, blockIndex + 1);
      return `<div class="pub-canvas-item" style="${frameToPercentStyle(frame)}" data-block-type="${escapeHtml(block.type)}">${renderBlockHtml(block, scope, { liveScene: options.liveScene })}</div>`;
    }).join('\n');
    return `<section class="pub-page" data-publish-page data-page-id="${escapeHtml(page.id)}" data-index="${index}" data-title="${escapeHtml(page.title)}" data-canvas="free" data-spa-step="${index}"${hidden}>
  <article class="pub-sheet pub-canvas-sheet">
    <div class="pub-canvas-title"><p class="pub-eyebrow">SLIDE ${number}</p><h1 class="pub-title">${escapeHtml(page.title)}</h1>${subtitle}</div>
    <div class="pub-canvas-blocks">${items}</div>
    <p class="pub-counter">${counter}</p>${footer}
  </article>
</section>`;
  }
  return `<section class="pub-page" data-publish-page data-page-id="${escapeHtml(page.id)}" data-index="${index}" data-title="${escapeHtml(page.title)}" data-spa-step="${index}"${hidden}>
  <article class="pub-sheet">
    <p class="pub-eyebrow">SLIDE ${number}</p>
    <h1 class="pub-title">${escapeHtml(page.title)}</h1>${subtitle}
    <div class="pub-blocks blocks">${renderBlocksHtml(page.blocks, scope, { liveScene: options.liveScene })}</div>
    <p class="pub-counter">${counter}</p>${footer}
  </article>
</section>`;
}
