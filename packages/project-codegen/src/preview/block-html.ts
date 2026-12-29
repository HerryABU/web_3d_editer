import katex from 'katex';
import { analyzeFormula, evaluateNamedStateText, renderTemplate } from '@web3d/formula-core';
import { isWidgetBlock, type TextBlock } from '@web3d/project-model';
import { escapeHtml } from '../emit/common/text.ts';
import { renderWidgetHtml } from './widget-html.ts';

export type PreviewScope = Record<string, number | undefined>;

function renderMath(latex: string): string {
  if (!latex) return '';
  try {
    // 静态预览用原生 MathML 输出：不依赖外部 CSS / 字体，在 Chromium 中可直接排版
    return katex.renderToString(latex, { output: 'mathml', throwOnError: false, strict: false });
  } catch {
    return escapeHtml(latex);
  }
}

const SHAPE_KINDS = ['bar', 'pill', 'outline', 'line', 'banner'] as const;
const SHAPE_TONES = ['accent', 'info', 'success', 'warn', 'neutral', 'dark'] as const;
const SHAPE_ALIGNS = ['left', 'center', 'right'] as const;

function pick<T extends string>(allowed: readonly T[], value: unknown, fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function renderCubeMarkup(): string {
  return '<div class="blk-scene3d-stage"><div class="blk-cube">'
    + '<span class="cube-face front"></span><span class="cube-face back"></span>'
    + '<span class="cube-face left"></span><span class="cube-face right"></span>'
    + '<span class="cube-face top"></span><span class="cube-face bottom"></span>'
    + '</div></div>';
}

export interface BlockRenderOptions {
  /** 真实 3D 舞台：scene3d 块输出 iframe 占位（发布页脚本在进入视口时注入 WebGL 场景） */
  liveScene?: boolean;
}

/** 把单个文本块渲染为静态预览 HTML（所有用户文本均转义，供文档/页面/游戏预览共用）。 */
export function renderBlockHtml(block: TextBlock, scope: PreviewScope = {}, options: BlockRenderOptions = {}): string {
  if (isWidgetBlock(block)) return renderWidgetHtml(block, scope);
  switch (block.type) {
    case 'heading':
      return `<h2 class="blk-heading level-${block.level}">${escapeHtml(block.text)}</h2>`;
    case 'paragraph':
      return `<p class="blk-paragraph">${escapeHtml(block.text)}</p>`;
    case 'textbox': {
      const body = block.dynamic ? renderTemplate(block.text, scope).text : block.text;
      return `<div class="blk-textbox">${block.title ? `<strong>${escapeHtml(block.title)}</strong>` : ''}<p>${escapeHtml(body)}</p></div>`;
    }
    case 'shape': {
      const kind = pick(SHAPE_KINDS, block.shape, 'bar');
      const tone = pick(SHAPE_TONES, block.tone, 'accent');
      const align = pick(SHAPE_ALIGNS, block.align, 'left');
      const width = Math.max(5, Math.min(100, Number.isFinite(block.width) ? block.width : 100));
      const height = Math.max(2, Math.min(180, Number.isFinite(block.height) ? block.height : 8));
      const label = kind !== 'line' && block.label ? `<span class="blk-shape-label">${escapeHtml(block.label)}</span>` : '';
      return `<div class="blk-shape blk-shape-${kind} tone-${tone} align-${align}">`
        + `<div class="blk-shape-piece" style="width:${width}%;height:${height}px">${label}</div></div>`;
    }
    case 'bullets':
      return `<ul class="blk-bullets">${block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
    case 'callout':
      return `<div class="blk-callout tone-${block.tone}">${escapeHtml(block.text)}</div>`;
    case 'stat':
      return `<div class="blk-stat"><span>${escapeHtml(block.label)}</span><strong>${escapeHtml(block.value)}</strong></div>`;
    case 'button':
      return `<button class="blk-button" data-action="${block.action}" data-target="${escapeHtml(block.targetPageId || '')}">${escapeHtml(block.label)}</button>`;
    case 'dropdown': {
      const selected = scope[block.variable || ''];
      const options = (block.options || []).map((option) => `<option value="${escapeHtml(option)}"${String(selected) === option ? ' selected' : ''}>${escapeHtml(option)}</option>`).join('');
      return `<label class="blk-control blk-dropdown"><span>${escapeHtml(block.label)}</span><select data-control-var="${escapeHtml(block.variable || '')}" data-action="${block.action || ''}" data-target="${escapeHtml(block.targetPageId || '')}">${options}</select></label>`;
    }
    case 'input': {
      const value = scope[block.variable || ''];
      return `<label class="blk-control blk-input"><span>${escapeHtml(block.label)}</span><input type="text" data-control-var="${escapeHtml(block.variable || '')}" placeholder="${escapeHtml(block.placeholder || '')}" value="${escapeHtml(value === undefined ? '' : String(value))}" /></label>`;
    }
    case 'checkbox': {
      const checked = Number(scope[block.variable || ''] || 0) !== 0;
      return `<label class="blk-control blk-checkbox"><input type="checkbox" data-control-var="${escapeHtml(block.variable || '')}"${checked ? ' checked' : ''} /><span>${escapeHtml(block.label)}</span></label>`;
    }
    case 'slider': {
      const min = Number.isFinite(block.min) ? block.min! : 0;
      const max = Number.isFinite(block.max) ? block.max! : 100;
      const step = Number.isFinite(block.step) && block.step! > 0 ? block.step! : 1;
      const current = scope[block.variable || ''];
      const value = typeof current === 'number' && Number.isFinite(current) ? current : min;
      return `<label class="blk-control blk-slider"><span>${escapeHtml(block.label)}</span><input type="range" data-control-var="${escapeHtml(block.variable || '')}" min="${min}" max="${max}" step="${step}" value="${value}" /><output>${value}</output></label>`;
    }
    case 'formula': {
      const analysis = analyzeFormula(block.source, scope, block.precision);
      const caption = block.caption ? `<span class="blk-formula-caption">${escapeHtml(block.caption)}</span>` : '';
      const math = analysis.latex ? `<span class="blk-formula-math">${renderMath(analysis.latex)}</span>` : '';
      const value = block.showValue && analysis.display !== undefined
        ? `<span class="blk-formula-value">= ${escapeHtml(analysis.display)}</span>` : '';
      const errorText = analysis.syntaxError
        ? `公式语法错误：${analysis.syntaxError}`
        : block.showValue && analysis.valueError ? analysis.valueError : '';
      const error = errorText ? `<span class="blk-formula-error">${escapeHtml(errorText)}</span>` : '';
      return `<div class="blk-formula">${caption}${math}${value}${error}</div>`;
    }
    case 'stateText': {
      const result = evaluateNamedStateText(block.states, scope, 4);
      const errors = result.errors.map((item) => `<span class="blk-formula-error">${escapeHtml(item)}</span>`).join('');
      return `<div class="blk-state-text"><span class="blk-state-badge">${escapeHtml(result.label || '状态')}</span>`
        + `<span class="blk-state-output">${escapeHtml(result.text)}</span>${errors}</div>`;
    }
    case 'scene3d': {
      const height = Math.max(160, Math.min(560, Number.isFinite(block.height) ? block.height : 280));
      const title = escapeHtml(block.title || '3D 演示');
      const caption = escapeHtml(block.caption);
      if (options.liveScene) {
        return `<div class="blk-scene3d blk-scene3d-live" style="height:${height}px" data-scene-stage>`
          + `<iframe class="blk-scene3d-frame" data-scene-frame title="${title}" loading="lazy"></iframe>`
          + `<div class="blk-scene3d-meta"><strong>${title}</strong><span>${caption}</span></div></div>`;
      }
      return `<div class="blk-scene3d" style="height:${height}px">${renderCubeMarkup()}`
        + `<div class="blk-scene3d-meta"><strong>${title}</strong>`
        + `<span>${caption}</span></div></div>`;
    }
    default:
      return '';
  }
}

export function renderBlocksHtml(blocks: TextBlock[], scope: PreviewScope = {}, options: BlockRenderOptions = {}): string {
  return blocks.map((block) => renderBlockHtml(block, scope, options)).join('');
}
