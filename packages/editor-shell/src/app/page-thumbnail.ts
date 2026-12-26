/**
 * 页面缩略图（桌面版）：把桌面壳返回的 BGRA 位图转成 data URL，并按页面内容缓存。
 * 纯逻辑（转换、缓存键）与 DOM 绘制（canvas）分开，方便单测。
 */
import { publishPageThumbnailSource } from '@web3d/project-codegen';
import type { PageDocument, ProjectDocument } from '@web3d/project-model';
import type { DesktopBridgeLike, DesktopThumbnailOptionsLike } from './desktop-bridge.ts';

/** 离屏视口与目标缩略图尺寸（与桌面壳主进程默认值一致；16:10）。 */
export const PAGE_THUMBNAIL_OPTIONS: DesktopThumbnailOptionsLike = {
  viewportWidth: 800,
  viewportHeight: 500,
  targetWidth: 160,
  targetHeight: 100,
};

const MAX_CACHE_ENTRIES = 120;
const cache = new Map<string, string>();

/** BGRA → RGBA（canvas ImageData 需要 RGBA；Electron capturePage 位图是 BGRA）。 */
export function bgraToRgba(bgra: Uint8Array): Uint8ClampedArray<ArrayBuffer> {
  if (!(bgra instanceof Uint8Array) || bgra.length % 4 !== 0) {
    throw new RangeError('bgra 长度必须是 4 的倍数');
  }
  const out = new Uint8ClampedArray(new ArrayBuffer(bgra.length));
  for (let i = 0; i < bgra.length; i += 4) {
    out[i] = bgra[i + 2];
    out[i + 1] = bgra[i + 1];
    out[i + 2] = bgra[i];
    out[i + 3] = bgra[i + 3];
  }
  return out;
}

/** 把 IPC 传来的位图字节统一成 Uint8Array（兼容结构化克隆后的各种类型）。 */
export function asBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (Array.isArray(value)) return Uint8Array.from(value as number[]);
  throw new TypeError('缩略图位图类型无效');
}

/** 缩略图缓存键：标题 / 副标题 / 全部块 / 项目变量变化时才重新渲染。 */
export function thumbnailCacheKey(project: ProjectDocument, page: PageDocument, index: number): string {
  return JSON.stringify([index, project.name, project.variables || {}, page.title, page.subtitle, page.blocks]);
}

export function peekPageThumbnail(key: string): string | null {
  return cache.get(key) ?? null;
}

export function clearPageThumbnailCache(): void {
  cache.clear();
}

function remember(key: string, value: string): void {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/** 把 BGRA 位图画到离屏 canvas 并导出 PNG data URL。 */
export function bitmapToDataUrl(width: number, height: number, bgra: Uint8Array): string {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('缩略图尺寸必须是正整数');
  }
  if (bgra.length !== width * height * 4) throw new RangeError('缩略图位图长度与尺寸不符');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas 不可用');
  ctx.putImageData(new ImageData(bgraToRgba(bgra), width, height), 0, 0);
  return canvas.toDataURL('image/png');
}

/** 请求桌面壳渲染一页缩略图；命中缓存直接返回 data URL。 */
export async function loadPageThumbnail(
  bridge: DesktopBridgeLike,
  project: ProjectDocument,
  page: PageDocument,
  index: number,
  key: string,
): Promise<string | null> {
  const cached = peekPageThumbnail(key);
  if (cached) return cached;
  if (!bridge.renderThumbnail) return null;
  const html = publishPageThumbnailSource(project, index);
  const shot = await bridge.renderThumbnail(html, PAGE_THUMBNAIL_OPTIONS);
  if (!shot || typeof shot.width !== 'number' || typeof shot.height !== 'number') return null;
  const bytes = asBytes(shot.bgra);
  if (bytes.length !== shot.width * shot.height * 4) throw new Error('缩略图位图长度与尺寸不符');
  const url = bitmapToDataUrl(shot.width, shot.height, bytes);
  remember(key, url);
  return url;
}
