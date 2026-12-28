import {
  createBlock, defaultLevelConfig, FREE_SLIDE_CANVAS, sanitizePageCanvas,
  type BlockType, type GameLevelConfig, type PageCanvas, type PageDocument, type PageKind, type TextBlock,
} from '../types/index.ts';
import { nextId } from '../utils/index.ts';

function replacePage(pages: PageDocument[], pageId: string, update: (page: PageDocument) => PageDocument): PageDocument[] {
  return pages.map((page) => (page.id === pageId ? update(page) : page));
}

export function findPage(pages: PageDocument[], pageId: string): PageDocument | undefined {
  return pages.find((page) => page.id === pageId);
}

export function addPage(
  pages: PageDocument[],
  options: { kind?: PageKind; title?: string; subtitle?: string; afterId?: string | null } = {},
): { pages: PageDocument[]; page: PageDocument } {
  const kind = options.kind || pages[pages.length - 1]?.kind || 'doc';
  const index = pages.length + 1;
  const page: PageDocument = {
    id: nextId('p'),
    title: options.title || (kind === 'level' ? `LEVEL ${String(index).padStart(2, '0')}` : `新页面 ${index}`),
    subtitle: options.subtitle || '',
    kind,
    // 新页面从空白页开始：需要什么内容由用户在「插入」里逐个添加文本框、公式或 3D 演示
    blocks: [],
    canvas: { ...FREE_SLIDE_CANVAS },
    ...(kind === 'level' ? { level: defaultLevelConfig(pages.filter((p) => p.kind === 'level').length) } : {}),
  };
  const at = options.afterId ? pages.findIndex((p) => p.id === options.afterId) : -1;
  const next = [...pages];
  next.splice(at >= 0 ? at + 1 : pages.length, 0, page);
  return { pages: next, page };
}

export function removePage(pages: PageDocument[], pageId: string): PageDocument[] {
  if (pages.length <= 1) return pages;
  return pages.filter((page) => page.id !== pageId);
}

export function duplicatePage(pages: PageDocument[], pageId: string): { pages: PageDocument[]; page: PageDocument | null } {
  const source = findPage(pages, pageId);
  if (!source) return { pages, page: null };
  const copy: PageDocument = {
    ...source,
    id: nextId('p'),
    title: `${source.title} 副本`,
    blocks: source.blocks.map((block) => ({ ...block, id: nextId('b'), ...(block.frame ? { frame: { ...block.frame } } : {}) })),
    ...(source.canvas ? { canvas: { ...source.canvas } } : {}),
    ...(source.level ? { level: { ...source.level } } : {}),
  };
  const at = pages.findIndex((page) => page.id === pageId);
  const next = [...pages];
  next.splice(at + 1, 0, copy);
  return { pages: next, page: copy };
}

export function movePage(pages: PageDocument[], pageId: string, direction: -1 | 1): PageDocument[] {
  const index = pages.findIndex((page) => page.id === pageId);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= pages.length) return pages;
  const next = [...pages];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function updatePage(
  pages: PageDocument[],
  pageId: string,
  patch: Partial<Pick<PageDocument, 'title' | 'subtitle' | 'kind' | 'canvas'>>,
): PageDocument[] {
  const canvas = patch.canvas ? sanitizePageCanvas(patch.canvas) : undefined;
  return replacePage(pages, pageId, (page) => ({ ...page, ...patch, ...(canvas ? { canvas } : {}) }));
}

export function updateLevelConfig(
  pages: PageDocument[],
  pageId: string,
  patch: Partial<GameLevelConfig>,
): PageDocument[] {
  return replacePage(pages, pageId, (page) => {
    const base = page.level || defaultLevelConfig(0);
    return { ...page, level: { ...base, ...patch, targetCount: Math.max(1, patch.targetCount ?? base.targetCount) } };
  });
}

export function addTextBlock(
  pages: PageDocument[],
  pageId: string,
  type: BlockType,
  afterBlockId?: string | null,
  seed?: Partial<TextBlock>,
): { pages: PageDocument[]; block: TextBlock | null } {
  const id = nextId('b');
  const base = createBlock(type, id);
  const block = (seed ? ({ ...base, ...seed, id, type } as TextBlock) : base);
  let inserted = false;
  const next = replacePage(pages, pageId, (page) => {
    const index = afterBlockId ? page.blocks.findIndex((b) => b.id === afterBlockId) : -1;
    const blocks = [...page.blocks];
    const at = index >= 0 ? index + 1 : page.blocks.length;
    blocks.splice(at, 0, block);
    inserted = true;
    return { ...page, blocks };
  });
  return { pages: inserted ? next : pages, block: inserted ? block : null };
}

export function updateBlock(
  pages: PageDocument[],
  pageId: string,
  blockId: string,
  patch: Partial<TextBlock>,
): PageDocument[] {
  return replacePage(pages, pageId, (page) => ({
    ...page,
    blocks: page.blocks.map((block) => (
      block.id === blockId ? ({ ...block, ...patch, id: block.id, type: block.type } as TextBlock) : block
    )),
  }));
}

export function removeBlock(pages: PageDocument[], pageId: string, blockId: string): PageDocument[] {
  return replacePage(pages, pageId, (page) => ({
    ...page,
    blocks: page.blocks.filter((block) => block.id !== blockId),
  }));
}

/** 把页面移动到指定下标（拖拽排序）；非法下标或原地移动返回原数组。 */
export function reorderPage(pages: PageDocument[], pageId: string, toIndex: number): PageDocument[] {
  const from = pages.findIndex((page) => page.id === pageId);
  if (from < 0) return pages;
  const to = Math.max(0, Math.min(pages.length - 1, Math.trunc(toIndex)));
  if (!Number.isFinite(to) || to === from) return pages;
  const next = [...pages];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

function cloneBlockWithId(block: TextBlock, id: string): TextBlock {
  const frame = block.frame
    ? { ...block.frame, x: Math.min(block.frame.x + 24, 1280 - block.frame.w), y: Math.min(block.frame.y + 24, 720 - block.frame.h), z: block.frame.z + 1 }
    : undefined;
  if (block.type === 'bullets') return { ...block, id, items: [...block.items], ...(frame ? { frame } : {}) };
  if (block.type === 'stateText') {
    return { ...block, id, states: block.states.map((state) => ({ ...state, id: nextId('s') })), ...(frame ? { frame } : {}) };
  }
  return { ...block, id, ...(frame ? { frame } : {}) };
}

/** 复制文本块并插入到原块之后（PowerPoint 的 Ctrl+D 体验）。 */
export function duplicateBlock(
  pages: PageDocument[],
  pageId: string,
  blockId: string,
): { pages: PageDocument[]; block: TextBlock | null } {
  const page = findPage(pages, pageId);
  const index = page ? page.blocks.findIndex((block) => block.id === blockId) : -1;
  if (!page || index < 0) return { pages, block: null };
  const copy = cloneBlockWithId(page.blocks[index], nextId('b'));
  const next = replacePage(pages, pageId, (current) => {
    const blocks = [...current.blocks];
    blocks.splice(index + 1, 0, copy);
    return { ...current, blocks };
  });
  return { pages: next, block: copy };
}

/** 把文本块移动到指定下标（拖拽排序）；非法下标或原地移动返回原数组。 */
export function reorderBlock(pages: PageDocument[], pageId: string, blockId: string, toIndex: number): PageDocument[] {
  const page = findPage(pages, pageId);
  if (!page) return pages;
  const from = page.blocks.findIndex((block) => block.id === blockId);
  if (from < 0) return pages;
  const to = Math.max(0, Math.min(page.blocks.length - 1, Math.trunc(toIndex)));
  if (!Number.isFinite(to) || to === from) return pages;
  return replacePage(pages, pageId, (current) => {
    const blocks = [...current.blocks];
    const [moved] = blocks.splice(from, 1);
    blocks.splice(to, 0, moved);
    return { ...current, blocks };
  });
}

export function moveBlock(pages: PageDocument[], pageId: string, blockId: string, direction: -1 | 1): PageDocument[] {
  return replacePage(pages, pageId, (page) => {
    const index = page.blocks.findIndex((block) => block.id === blockId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= page.blocks.length) return page;
    const blocks = [...page.blocks];
    [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
    return { ...page, blocks };
  });
}
