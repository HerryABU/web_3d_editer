import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

/**
 * 生成桌面安装包图标（256×256 圆角蓝色底 + 白色等轴测立方体），
 * 纯 Node 写入 PNG/ICO，不依赖图像库或系统绘图 API。
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = resolve(root, 'packages/desktop-shell/build');
const SIZE = 256;

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function blend(rgb, color, alpha) {
  return [
    rgb[0] + (color[0] - rgb[0]) * alpha,
    rgb[1] + (color[1] - rgb[1]) * alpha,
    rgb[2] + (color[2] - rgb[2]) * alpha,
  ];
}

function roundedRectDistance(x, y, halfW, halfH, radius) {
  const dx = Math.abs(x) - (halfW - radius);
  const dy = Math.abs(y) - (halfH - radius);
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - radius;
}

function pointInPolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersects = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function distanceToSegment(x, y, a, b) {
  const [ax, ay] = a;
  const [bx, by] = b;
  const lengthSquared = (bx - ax) ** 2 + (by - ay) ** 2;
  const t = lengthSquared === 0 ? 0 : clamp01(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / lengthSquared);
  return Math.hypot(x - (ax + t * (bx - ax)), y - (ay + t * (by - ay)));
}

function renderIcon(size = SIZE) {
  const k = size / 256;
  const pt = ([x, y]) => [x * k, y * k];
  const pixels = Buffer.alloc(size * size * 4);
  const T = pt([128, 60]);
  const L = pt([62, 97]);
  const R = pt([194, 97]);
  const C = pt([128, 134]);
  const LL = pt([62, 171]);
  const LR = pt([194, 171]);
  const B = pt([128, 208]);
  const faces = [
    { points: [T, L, C, R], color: [255, 255, 255], alpha: 0.3 },
    { points: [L, LL, B, C], color: [255, 255, 255], alpha: 0.14 },
    { points: [C, B, LR, R], color: [255, 255, 255], alpha: 0.2 },
  ];
  const edges = [
    [T, L], [L, LL], [LL, B], [B, LR], [LR, R], [R, T],
    [C, L], [C, R], [C, B],
  ];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const coverage = clamp01(0.5 - roundedRectDistance(px - 128 * k, py - 128 * k, 114 * k, 114 * k, 50 * k));
      const index = (y * size + x) * 4;
      if (coverage <= 0) continue;

      const t = (px + py) / (2 * size);
      let rgb = [Math.round(79 - (79 - 29) * t), Math.round(141 - (141 - 78) * t), Math.round(255 - (255 - 216) * t)];
      const gloss = clamp01(1 - py / (120 * k)) * 0.12;
      rgb = blend(rgb, [255, 255, 255], gloss);

      for (const face of faces) {
        if (pointInPolygon(px, py, face.points)) rgb = blend(rgb, face.color, face.alpha);
      }
      for (const [a, b] of edges) {
        const lineAlpha = clamp01(4.5 - distanceToSegment(px, py, a, b));
        if (lineAlpha > 0) rgb = blend(rgb, [255, 255, 255], lineAlpha);
      }

      pixels[index] = Math.round(rgb[0]);
      pixels[index + 1] = Math.round(rgb[1]);
      pixels[index + 2] = Math.round(rgb[2]);
      pixels[index + 3] = Math.round(coverage * 255);
    }
  }
  return pixels;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    signature,
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeIcoFromPng(png) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry[0] = 0;
  entry[1] = 0;
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, png]);
}

const png256 = encodePng(SIZE, SIZE, renderIcon(256));
const png512 = encodePng(512, 512, renderIcon(512));
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'icon.png'), png512);
writeFileSync(resolve(outDir, 'icon-256.png'), png256);
writeFileSync(resolve(outDir, 'icon.ico'), encodeIcoFromPng(png256));
console.log(`app icon generated (512x512 png + 256x256 ico): ${resolve(outDir, 'icon.ico')}`);
