import { Open } from 'unzipper';
import { attr, childrenByLocal, firstByLocal, parseXml, textOf } from './ooxml.ts';

export interface PptxSlideXml {
  index: number;
  path: string;
  xml: string;
  rels: Record<string, string>;
}

export interface PptxDocument {
  slideWidthEmu: number;
  slideHeightEmu: number;
  slides: PptxSlideXml[];
  media: Record<string, { mime: string; data: Buffer }>;
  warnings: string[];
}

const MAX_ENTRIES = 4000;
const MAX_FILE_BYTES = 32 * 1024 * 1024;
const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml', emf: 'image/x-emf', wmf: 'image/x-wmf',
};

function normalizeTarget(basePath: string, target: string): string {
  const baseDir = basePath.split('/').slice(0, -1);
  const parts = target.replace(/\\/g, '/').split('/');
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') baseDir.pop();
    else baseDir.push(part);
  }
  return baseDir.join('/');
}

function parseRels(xml: string, basePath: string): Record<string, string> {
  if (!xml.trim()) return {};
  const doc = parseXml(xml);
  const out: Record<string, string> = {};
  for (const rel of childrenByLocal(doc.documentElement, 'Relationship')) {
    const id = attr(rel, 'Id');
    const target = attr(rel, 'Target');
    if (id && target && !/^https?:/i.test(target)) out[id] = normalizeTarget(basePath, target);
  }
  return out;
}

/** 解析 .pptx（OOXML ZIP）：提取幻灯片顺序、页面尺寸、关系表与媒体资源。 */
export async function parsePptx(bytes: Uint8Array): Promise<PptxDocument> {
  const buffer = Buffer.from(bytes);
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error('不是有效的 .pptx 文件（缺少 ZIP 文件头）');
  }
  const archive = await Open.buffer(buffer);
  const files = archive.files.filter((entry) => entry.type === 'File' && entry.path.length < 512).slice(0, MAX_ENTRIES);
  const byPath = new Map<string, typeof files[number]>();
  for (const entry of files) byPath.set(entry.path.replace(/\\/g, '/'), entry);

  const readText = async (path: string): Promise<string | null> => {
    const entry = byPath.get(path);
    if (!entry) return null;
    const content = await entry.buffer();
    if (content.length > MAX_FILE_BYTES) throw new Error(`PPTX 条目过大: ${path}`);
    return content.toString('utf8');
  };

  const warnings: string[] = [];
  const presentationXml = await readText('ppt/presentation.xml');
  if (!presentationXml) throw new Error('PPTX 缺少 ppt/presentation.xml');
  const presentation = parseXml(presentationXml);
  const sldSz = firstByLocal(presentation.documentElement, 'sldSz');
  const slideWidthEmu = Number(attr(sldSz, 'cx')) || 12192000;
  const slideHeightEmu = Number(attr(sldSz, 'cy')) || 6858000;
  const presRels = parseRels((await readText('ppt/_rels/presentation.xml.rels')) || '', 'ppt/presentation.xml');

  const slideIds = childrenByLocal(firstByLocal(presentation.documentElement, 'sldIdLst'), 'sldId');
  const slidePaths: string[] = [];
  for (const slideId of slideIds) {
    const path = presRels[attr(slideId, 'id')];
    if (path && byPath.has(path)) slidePaths.push(path);
  }
  for (const entry of files) {
    if (/^ppt\/slides\/slide\d+\.xml$/.test(entry.path) && !slidePaths.includes(entry.path)) slidePaths.push(entry.path);
  }
  slidePaths.sort((a, b) => {
    const na = Number(a.match(/slide(\d+)\.xml$/)?.[1] || 0);
    const nb = Number(b.match(/slide(\d+)\.xml$/)?.[1] || 0);
    return na - nb;
  });
  if (!slidePaths.length) throw new Error('PPTX 中没有可导入的幻灯片');

  const slides: PptxSlideXml[] = [];
  for (let index = 0; index < slidePaths.length; index += 1) {
    const path = slidePaths[index];
    const xml = await readText(path);
    if (!xml) continue;
    const relsPath = `${path.split('/').slice(0, -1).join('/')}/_rels/${path.split('/').pop()}.rels`;
    const rels = parseRels((await readText(relsPath)) || '', path);
    slides.push({ index, path, xml, rels });
  }

  const media: PptxDocument['media'] = {};
  for (const entry of files) {
    if (!entry.path.startsWith('ppt/media/')) continue;
    const ext = entry.path.split('.').pop()?.toLowerCase() || '';
    const mime = MIME[ext];
    if (!mime) continue;
    const data = await entry.buffer();
    if (data.length > MAX_FILE_BYTES) { warnings.push(`媒体文件过大已跳过: ${entry.path}`); continue; }
    media[entry.path] = { mime, data };
  }
  return { slideWidthEmu, slideHeightEmu, slides, media, warnings };
}

/** 把 OOXML 的文本内容提取成字符串（保留段落换行）。 */
export function extractParagraphs(txBody: Element | null): string[] {
  if (!txBody) return [];
  const lines: string[] = [];
  for (const paragraph of childrenByLocal(txBody, 'p')) {
    const pieces: string[] = [];
    const collect = (node: Node) => {
      for (let child = node.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 3) pieces.push(textOf(child as unknown as Element));
        else if (child.nodeType === 1) collect(child);
      }
    };
    for (const run of childrenByLocal(paragraph, 'r')) {
      const t = firstByLocal(run, 't');
      if (t) pieces.push(textOf(t));
      else collect(run);
    }
    const line = pieces.join('').trim();
    if (line) lines.push(line);
  }
  return lines;
}
