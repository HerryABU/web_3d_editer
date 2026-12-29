import {
  createBlock, defaultBlockFrame, SLIDE_HEIGHT, SLIDE_WIDTH,
  type BlockFrame, type PageDocument, type TextBlock, type WidgetBlock,
} from '@web3d/project-model';
import { bytesToBase64 } from './base64.ts';
import { attr, descendantsByLocal, firstByLocal, localName, parseXml } from './ooxml.ts';
import { extractParagraphs, type PptxDocument, type PptxSlideXml } from './parse-pptx.ts';

interface ShapeGeometry {
  x: number;
  y: number;
  w: number;
  h: number;
  prst: string;
  fill: string;
  fontSize: number;
  lines: string[];
  embed: string;
}

function emuToLogical(value: number, totalEmu: number, size: number): number {
  if (!Number.isFinite(value) || totalEmu <= 0) return 0;
  return Math.round((value / totalEmu) * size);
}

function clampFrame(raw: BlockFrame): BlockFrame {
  const w = Math.max(40, Math.min(SLIDE_WIDTH, raw.w));
  const h = Math.max(28, Math.min(SLIDE_HEIGHT, raw.h));
  return {
    x: Math.max(0, Math.min(SLIDE_WIDTH - w, raw.x)),
    y: Math.max(0, Math.min(SLIDE_HEIGHT - h, raw.y)),
    w,
    h,
    z: raw.z,
  };
}

function readGeometry(node: Element, doc: PptxDocument): ShapeGeometry {
  const xfrm = firstByLocal(firstByLocal(node, 'spPr') || firstByLocal(node, 'grpSpPr'), 'xfrm')
    || firstByLocal(node, 'xfrm');
  const off = firstByLocal(xfrm, 'off');
  const ext = firstByLocal(xfrm, 'ext');
  const x = emuToLogical(Number(attr(off, 'x')), doc.slideWidthEmu, SLIDE_WIDTH);
  const y = emuToLogical(Number(attr(off, 'y')), doc.slideHeightEmu, SLIDE_HEIGHT);
  const w = emuToLogical(Number(attr(ext, 'cx')), doc.slideWidthEmu, SLIDE_WIDTH);
  const h = emuToLogical(Number(attr(ext, 'cy')), doc.slideHeightEmu, SLIDE_HEIGHT);
  const geom = firstByLocal(firstByLocal(node, 'spPr'), 'prstGeom');
  const prst = attr(geom, 'prst');
  const color = firstByLocal(firstByLocal(firstByLocal(node, 'spPr'), 'solidFill'), 'srgbClr');
  const fill = attr(color, 'val');
  const sizes = descendantsByLocal(node, 'rPr').map((rpr) => Number(attr(rpr, 'sz')) || 0);
  const fontSize = sizes.length ? Math.max(...sizes) : 0;
  const blip = firstByLocal(firstByLocal(node, 'blipFill'), 'blip');
  return {
    x, y, w, h, prst, fill, fontSize,
    lines: extractParagraphs(firstByLocal(node, 'txBody')),
    embed: attr(blip, 'embed') || attr(blip, 'link'),
  };
}

function toneOfFill(fill: string): 'accent' | 'info' | 'success' | 'warn' | 'neutral' | 'dark' {
  if (!fill) return 'accent';
  const n = parseInt(fill, 16);
  if (!Number.isFinite(n)) return 'accent';
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  if (r > 200 && g < 120 && b < 120) return 'warn';
  if (g > 140 && r < 140) return 'success';
  if (b > 160 && r < 140) return 'info';
  if (r + g + b < 180) return 'dark';
  if (Math.abs(r - g) < 24 && Math.abs(g - b) < 24) return 'neutral';
  return 'accent';
}

/** 把单张 PPTX 幻灯片的形状 / 图片映射为 16:9 画布上的可编辑块。 */
export function convertSlideToBlocks(slide: PptxSlideXml, doc: PptxDocument): TextBlock[] {
  const xml = parseXml(slide.xml);
  const spTree = descendantsByLocal(xml, 'spTree')[0];
  if (!spTree) return [];
  const blocks: TextBlock[] = [];
  let z = 1;

  for (let node = spTree.firstChild; node; node = node.nextSibling) {
    if (node.nodeType !== 1) continue;
    const tag = localName(node);
    if (tag !== 'sp' && tag !== 'pic') continue;
    const shape = readGeometry(node as Element, doc);
    const frame = clampFrame({
      x: shape.x, y: shape.y, w: shape.w || 360, h: shape.h || 120, z: z++,
    });

    if (tag === 'pic' || shape.embed) {
      const mediaPath = slide.rels[shape.embed];
      const media = mediaPath ? doc.media[mediaPath] : undefined;
      if (!media) continue;
      const widget = createBlock('image', `b_ppt_${slide.index}_${z}`) as WidgetBlock;
      widget.src = `data:${media.mime};base64,${bytesToBase64(media.data)}`;
      widget.label = shape.lines.join(' ') || `图片 ${z}`;
      blocks.push({ ...widget, frame });
      continue;
    }

    const text = shape.lines.join('\n').trim();
    if (text) {
      if (shape.fontSize >= 2800 || (shape.y < 120 && shape.fontSize >= 2200)) {
        const block = createBlock('heading', `b_ppt_${slide.index}_${z}`) as TextBlock;
        if (block.type === 'heading') blocks.push({ ...block, text, level: shape.fontSize >= 3600 ? 1 : 2, frame });
        else blocks.push({ ...block, frame });
      } else {
        const block = createBlock('textbox', `b_ppt_${slide.index}_${z}`);
        if (block.type === 'textbox') blocks.push({ ...block, text, dynamic: false, frame });
        else blocks.push({ ...block, frame });
      }
      continue;
    }

    if (shape.prst === 'line') {
      const block = createBlock('shape', `b_ppt_${slide.index}_${z}`);
      if (block.type === 'shape') blocks.push({ ...block, shape: 'line', tone: toneOfFill(shape.fill), width: 100, height: 3, frame });
      continue;
    }
    if (shape.prst && shape.prst !== 'rect') {
      const block = createBlock('shape', `b_ppt_${slide.index}_${z}`);
      if (block.type === 'shape') {
        blocks.push({
          ...block,
          shape: shape.prst === 'roundRect' ? 'pill' : 'outline',
          tone: toneOfFill(shape.fill),
          width: 100,
          height: Math.max(4, Math.min(180, frame.h)),
          frame,
        });
      }
    }
  }
  return blocks;
}

/** 把完整 PPTX 文档映射成 16:9 自由画布页面列表。 */
export function convertPptxToPages(doc: PptxDocument): PageDocument[] {
  return doc.slides.map((slide, index) => {
    const blocks = convertSlideToBlocks(slide, doc);
    const firstHeading = blocks.find((block) => block.type === 'heading');
    const title = firstHeading && firstHeading.type === 'heading'
      ? firstHeading.text
      : `导入幻灯片 ${String(index + 1).padStart(2, '0')}`;
    return {
      id: `p_ppt_${index + 1}`,
      title,
      subtitle: '',
      kind: 'slide',
      canvas: { width: SLIDE_WIDTH, height: SLIDE_HEIGHT, mode: 'free' },
      blocks,
    };
  });
}

/** 兜底：若某类形状没有有效尺寸，给出默认错开的画布坐标。 */
export function fallbackFrame(index: number): BlockFrame {
  return defaultBlockFrame('textbox', index, index + 1);
}
