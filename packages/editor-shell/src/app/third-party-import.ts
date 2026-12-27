import {
  createBlankProject, defaultBlockFrame, type PageDocument, type ProjectDocument,
  type TextBlock, type UiFramework,
} from '@web3d/project-model';
import type { ViewportEngine } from '@web3d/scene-model';
import type { ThirdPartyHtmlImport } from '@web3d/web-source-parser';

const CANVAS_W = 1280;
const CANVAS_H = 720;
const MAX_PAGES = 16;
const MAX_BLOCKS_PER_PAGE = 10;

function blockFromElement(tag: string, text: string, attrs: Record<string, string>, id: string): TextBlock | null {
  const clean = text.replace(/\s+/g, ' ').trim();
  const label = attrs['aria-label'] || attrs.placeholder || attrs.title || clean || tag.toUpperCase();
  switch (tag) {
    case 'h1': return { id, type: 'heading', text: clean || label, level: 1 };
    case 'h2': return { id, type: 'heading', text: clean || label, level: 2 };
    case 'h3': case 'h4': case 'h5': case 'h6': return { id, type: 'heading', text: clean || label, level: 3 };
    case 'button': return { id, type: 'button', label, action: 'next' };
    case 'input':
      if (attrs.type === 'range') return { id, type: 'slider', label, variable: attrs.name || 'value', min: Number(attrs.min ?? 0), max: Number(attrs.max ?? 100), step: Number(attrs.step ?? 1) };
      if (attrs.type === 'checkbox') return { id, type: 'checkbox', label, variable: attrs.name || 'enabled' };
      return { id, type: 'input', label, placeholder: attrs.placeholder || '', variable: attrs.name || 'input' };
    case 'select': return { id, type: 'dropdown', label, options: clean ? clean.split(/\s+/).slice(0, 8) : ['选项 A', '选项 B'], variable: attrs.name || 'option' };
    case 'img': case 'svg': case 'canvas': case 'video': case 'iframe':
      return { id, type: 'textbox', title: attrs.alt || attrs.title || tag.toUpperCase(), text: clean || `[${tag} 元素：在源码视图中保留原始标签与属性]`, dynamic: false };
    default:
      return clean ? { id, type: 'paragraph', text: clean.slice(0, 600) } : null;
  }
}

/** 把第三方 HTML 的 AST 可编辑块映射为 16:9 自由画布页面；原始源码原样保留在 sourceFiles。 */
export function projectFromThirdPartyHtml(
  imported: ThirdPartyHtmlImport,
  fallback: { framework: UiFramework; engine: ViewportEngine },
): ProjectDocument {
  const base = createBlankProject({
    name: imported.title.replace(/\.html?$/i, '') || '第三方 HTML',
    mode: 'document',
    framework: fallback.framework,
    engine: fallback.engine,
  });
  const pages: PageDocument[] = [];
  let current: TextBlock[] = [];
  let pageNo = 1;
  let blockNo = 0;

  const flush = () => {
    if (current.length === 0) return;
    const margin = 60;
    const gap = 12;
    const height = Math.min(96, Math.floor((CANVAS_H - margin * 2 - gap * (current.length - 1)) / current.length));
    const blocks = current.map((block, index) => ({
      ...block,
      frame: {
        ...defaultBlockFrame(block.type, index, index + 1),
        x: margin,
        y: margin + index * (height + gap),
        w: CANVAS_W - margin * 2,
        h: height,
        z: index + 1,
      },
    }));
    pages.push({
      id: `imp_p${pageNo++}`,
      title: pages.length === 0 ? imported.title : `${imported.title} · ${pages.length + 1}`,
      subtitle: `${imported.entryPath} · AST 映射`,
      kind: 'slide',
      blocks,
      canvas: { mode: 'free', width: CANVAS_W, height: CANVAS_H },
    });
    current = [];
  };

  for (const item of imported.editableBlocks) {
    if (pages.length >= MAX_PAGES - 1) break;
    const isStep = item.attrs['data-spa-step'] !== undefined || item.tag === 'section' && item.attrs.id === '';
    if (isStep && current.length > 0) flush();
    if (current.length >= MAX_BLOCKS_PER_PAGE) flush();
    const block = blockFromElement(item.tag, item.text, item.attrs, `imp_b${++blockNo}`);
    if (block) current.push(block);
  }
  flush();
  if (pages.length === 0) {
    pages.push({
      id: 'imp_p1',
      title: imported.title,
      subtitle: `${imported.entryPath} · 原始源码保留在「源码与编译」中`,
      kind: 'slide',
      blocks: [],
      canvas: { mode: 'free', width: CANVAS_W, height: CANVAS_H },
    });
  }

  const files = imported.files.map((file) => ({ path: file.path, content: file.content }));
  if (!files.some((file) => file.path === 'index.html')) {
    files.unshift({ path: 'index.html', content: imported.ast.source });
  }
  return {
    ...base,
    pages,
    sourceFiles: files,
    outputMode: 'multi-html',
  };
}
