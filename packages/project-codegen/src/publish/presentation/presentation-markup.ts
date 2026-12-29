import type { PageDocument } from '@web3d/project-model';
import { escapeHtml } from '../../emit/common/text.ts';

/** 顶部放映进度条：固定视口顶部，宽度由翻页脚本更新（静态初值 = 第 1 页）。 */
export function buildPresentationProgress(widthPercent: number): string {
  const width = Math.max(0, Math.min(100, Number.isFinite(widthPercent) ? widthPercent : 0));
  return `<div class="pub-progress" aria-hidden="true"><i data-pub-progress style="width:${width.toFixed(2)}%"></i></div>`;
}

/**
 * 页码跳转下拉控件（翻页与跳转分离）：选项值默认单文件页码索引，
 * 传入 hrefs 时用于多文件成品（直接切换页面文件）。
 */
export function buildJumpSelect(pages: PageDocument[], currentIndex = 0, hrefs?: string[]): string {
  const options = pages.map((page, index) => {
    const value = escapeHtml(hrefs?.[index] ?? String(index));
    const label = escapeHtml(`${String(index + 1).padStart(2, '0')} · ${page.title || `第 ${index + 1} 页`}`);
    return `<option value="${value}"${index === currentIndex ? ' selected' : ''}>${label}</option>`;
  }).join('');
  const attrName = hrefs ? 'data-pub-jump-link' : 'data-pub-jump';
  return `<label class="pub-jump" title="直接跳转到指定页"><span>跳转</span><select ${attrName} aria-label="跳转到指定页">${options}</select></label>`;
}

/** 滚动预设的翻页栏：上一页 / 圆点 / 下一页 / 跳转下拉（由 SCROLL_SCRIPT 驱动）。 */
export function buildScrollControls(pages: PageDocument[]): string {
  const dots = pages.map((page, index) => `<button type="button" data-pub-dot="${index}" class="${index === 0 ? 'active' : ''}" aria-label="第 ${index + 1} 页：${escapeHtml(page.title)}"></button>`).join('');
  return `<nav class="pub-controls" aria-label="翻页"><button type="button" data-pub-prev disabled>← 上一页</button><div class="pub-dots">${dots}</div><button type="button" data-pub-next>下一页 →</button>${buildJumpSelect(pages)}</nav>`;
}

/** PPT 放映控制栏：翻页 + 进度点 + 跳转下拉 + 总览 + 全屏放映 + 快捷键帮助（由 PPT_SCRIPT 驱动）。 */
export function buildPresentationControls(pages: PageDocument[]): string {
  const dots = pages.map((page, index) => `<button type="button" data-pub-dot="${index}" class="${index === 0 ? 'active' : ''}" aria-label="第 ${index + 1} 页：${escapeHtml(page.title)}" title="${escapeHtml(page.title)}"></button>`).join('');
  return `<nav class="pub-controls" aria-label="放映控制">`
    + '<button type="button" data-pub-prev disabled>← 上一页</button>'
    + `<div class="pub-dots">${dots}</div>`
    + '<button type="button" data-pub-next>下一页 →</button>'
    + buildJumpSelect(pages)
    + '<span class="pub-controls-sep" aria-hidden="true"></span>'
    + '<button type="button" data-pub-overview-toggle aria-expanded="false" title="幻灯片总览（O）">▦ 总览</button>'
    + '<button type="button" data-pub-present aria-pressed="false" title="全屏放映（F / F5）">⛶ 放映</button>'
    + '<button type="button" data-pub-help-toggle aria-expanded="false" title="快捷键（?）" aria-label="快捷键">?</button>'
    + '</nav>';
}

/** 放映快捷键说明（静态浮层，PPT_SCRIPT 负责显隐；同时供读者与打印前查看）。 */
export function buildPresentationHelp(): string {
  const keys: Array<[string, string]> = [
    ['← → / Space', '上一页 / 下一页（滚轮、触屏上下左右滑动同样可翻页）'],
    ['Home / End', '回到第一页 / 跳到最后一页'],
    ['F / F5', '开始或退出全屏放映（Shift+F5 从当前页开始）'],
    ['O', '打开 / 关闭幻灯片总览'],
    ['B / W', '黑屏 / 白屏（任意键或点击恢复）'],
    ['?', '打开 / 关闭本快捷键说明'],
    ['Esc', '关闭总览或帮助，退出全屏'],
  ];
  const rows = keys.map(([combo, desc]) => {
    const kbd = combo.split(' / ').map((part) => (part === 'Space' ? '<kbd>Space</kbd>' : `<kbd>${escapeHtml(part)}</kbd>`)).join(' / ');
    return `      <div><dt>${kbd}</dt><dd>${escapeHtml(desc)}</dd></div>`;
  }).join('\n');
  return `<div class="pub-help" data-pub-help hidden role="dialog" aria-modal="true" aria-label="放映快捷键">
  <div class="pub-help-card">
    <p class="pub-help-eyebrow">PRESENTATION</p>
    <h2>放映快捷键</h2>
    <dl class="pub-help-keys">
${rows}
    </dl>
    <button type="button" class="pub-help-close" data-pub-help-close>知道了</button>
  </div>
</div>`;
}

/** 放映浮层集合：进度条之外的辅助层（快捷键帮助、黑白屏、读屏播报区域），放在 </main> 之后。 */
export function buildPresentationOverlays(): string {
  return [
    '<div class="pub-blank" data-pub-blank hidden aria-hidden="true"></div>',
    '<p class="pub-sr" data-pub-live aria-live="polite"></p>',
    buildPresentationHelp(),
  ].join('\n');
}
