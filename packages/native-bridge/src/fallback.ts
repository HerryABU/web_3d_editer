import type { SearchFile, SearchHit, SearchOptions } from './types.ts';

const FNV_OFFSET_BASIS = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const U64_MASK = 0xffffffffffffffffn;
const DEFAULT_MAX_HITS_PER_FILE = 20;
const PREVIEW_MAX_CHARS = 120;

/** FNV-1a 64 位哈希（输入按 UTF-8 字节），与 native/rust-core 的 fnv1a64_hex 保持一致。 */
export function fnv1a64HexFallback(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let hash = FNV_OFFSET_BASIS;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * FNV_PRIME) & U64_MASK;
  }
  return hash.toString(16).padStart(16, '0');
}

function buildPreview(line: string): string {
  const trimmed = line.trim();
  const chars = Array.from(trimmed);
  return chars.length > PREVIEW_MAX_CHARS ? chars.slice(0, PREVIEW_MAX_CHARS).join('') : trimmed;
}

/** 单个文件内的文本检索，与 native/rust-core 的 search_text 语义一致。 */
export function searchTextFallback(text: string, query: string, caseSensitive: boolean): Array<{ line: number; column: number; preview: string }> {
  if (!query) return [];
  const hits: Array<{ line: number; column: number; preview: string }> = [];
  const needle = caseSensitive ? query : query.toLowerCase();
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index].endsWith('\r') ? lines[index].slice(0, -1) : lines[index];
    const haystack = caseSensitive ? rawLine : rawLine.toLowerCase();
    let from = 0;
    while (from <= haystack.length - needle.length) {
      const found = haystack.indexOf(needle, from);
      if (found < 0) break;
      hits.push({ line: index + 1, column: found + 1, preview: buildPreview(rawLine) });
      from = found + Math.max(1, needle.length);
    }
  }
  return hits;
}

/** 跨文件检索的 TS 回退实现（含每文件命中上限）。 */
export function searchFilesFallback(files: readonly SearchFile[], query: string, options: SearchOptions = {}): SearchHit[] {
  if (!query) return [];
  const caseSensitive = options.caseSensitive === true;
  const limit = options.maxHitsPerFile ?? DEFAULT_MAX_HITS_PER_FILE;
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('maxHitsPerFile 必须是正整数');
  const results: SearchHit[] = [];
  for (const file of files) {
    const hits = searchTextFallback(file.text, query, caseSensitive).slice(0, limit);
    for (const hit of hits) results.push({ path: file.path, ...hit });
  }
  return results;
}

export interface DownsampleTarget {
  width: number;
  height: number;
  pixels: Uint8Array;
  targetWidth: number;
  targetHeight: number;
}

export function validateDownsampleInput(input: DownsampleTarget): void {
  const { width, height, pixels, targetWidth, targetHeight } = input;
  for (const [name, value] of [['width', width], ['height', height], ['targetWidth', targetWidth], ['targetHeight', targetHeight]] as const) {
    if (!Number.isInteger(value) || value < 1) throw new RangeError(`${name} 必须是正整数`);
  }
  if (!(pixels instanceof Uint8Array)) throw new TypeError('pixels 必须是 Uint8Array');
  if (pixels.length < width * height * 4) {
    throw new RangeError(`pixels 长度不足：需要 ${width * height * 4} 字节，实际 ${pixels.length}`);
  }
}

/**
 * RGBA 位图区域平均重采样（缩略图用）。
 * 目标像素 (x, y) 覆盖源矩形 [floor(x*w/tw), floor((x+1)*w/tw)) × [floor(y*h/th), floor((y+1)*h/th))，
 * 至少包含 1 个源像素；四通道独立求平均并四舍五入。与 native/cpp-render 的 downsample_rgba 一致。
 */
export function downsampleRgbaFallback(
  width: number,
  height: number,
  pixels: Uint8Array,
  targetWidth: number,
  targetHeight: number,
): Uint8Array {
  validateDownsampleInput({ width, height, pixels, targetWidth, targetHeight });
  const output = new Uint8Array(targetWidth * targetHeight * 4);
  for (let ty = 0; ty < targetHeight; ty += 1) {
    const y0 = Math.floor((ty * height) / targetHeight);
    let y1 = Math.floor(((ty + 1) * height) / targetHeight);
    if (y1 <= y0) y1 = y0 + 1;
    if (y1 > height) y1 = height;
    for (let tx = 0; tx < targetWidth; tx += 1) {
      const x0 = Math.floor((tx * width) / targetWidth);
      let x1 = Math.floor(((tx + 1) * width) / targetWidth);
      if (x1 <= x0) x1 = x0 + 1;
      if (x1 > width) x1 = width;
      let r = 0, g = 0, b = 0, a = 0;
      let count = 0;
      for (let sy = y0; sy < y1; sy += 1) {
        for (let sx = x0; sx < x1; sx += 1) {
          const offset = (sy * width + sx) * 4;
          r += pixels[offset];
          g += pixels[offset + 1];
          b += pixels[offset + 2];
          a += pixels[offset + 3];
          count += 1;
        }
      }
      const out = (ty * targetWidth + tx) * 4;
      output[out] = Math.round(r / count);
      output[out + 1] = Math.round(g / count);
      output[out + 2] = Math.round(b / count);
      output[out + 3] = Math.round(a / count);
    }
  }
  return output;
}
