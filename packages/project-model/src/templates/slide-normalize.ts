import { defaultBlockFrame, FREE_SLIDE_CANVAS, type PageDocument } from '../types/index.ts';

/** 把所有模板页统一归一为 PPT 16:9 自由画布，并为没有坐标的块补默认坐标。 */
export function toSlidePages(pages: PageDocument[]): PageDocument[] {
  return pages.map((page) => ({
    ...page,
    canvas: { ...FREE_SLIDE_CANVAS },
    blocks: page.blocks.map((block, index) => ({
      ...block,
      frame: block.frame ? { ...block.frame } : defaultBlockFrame(block.type, index, index + 1),
    })),
  }));
}
