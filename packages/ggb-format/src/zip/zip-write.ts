import { crc32 } from './crc32.ts';
import { deflateRaw } from './deflate.ts';

export interface ZipInput {
  path: string;
  data: Uint8Array | string;
  /** 是否尝试 raw deflate 压缩（默认 true；环境不支持时自动回退 store） */
  compress?: boolean;
}

/** 固定 DOS 时间戳（2026-01-01 00:00:00），保证同一输入多次打包字节一致。 */
const DOS_TIME = 0;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
const UTF8_FLAG = 0x0800;

interface PreparedEntry {
  name: Uint8Array;
  data: Uint8Array;
  payload: Uint8Array;
  method: 0 | 8;
  crc: number;
}

async function prepareEntry(entry: ZipInput): Promise<PreparedEntry> {
  const encoder = new TextEncoder();
  const name = encoder.encode(entry.path.replace(/\\/g, '/'));
  const data: Uint8Array = typeof entry.data === 'string' ? encoder.encode(entry.data) : entry.data.slice();
  let payload: Uint8Array = data;
  let method: 0 | 8 = 0;
  if (entry.compress !== false) {
    const deflated = await deflateRaw(data);
    if (deflated && deflated.length < data.length) {
      payload = deflated;
      method = 8;
    }
  }
  return { name, data, payload, method, crc: crc32(data) };
}

/**
 * 生成标准 ZIP 字节（store / raw-deflate 二选一、UTF-8 文件名、无压缩库依赖）。
 * 浏览器（Chromium/Electron）与 Node 18+ 均可用。
 */
export async function buildZipArchive(entries: ZipInput[]): Promise<Uint8Array> {
  const prepared = await Promise.all(entries.map(prepareEntry));
  const localSize = prepared.reduce((sum, e) => sum + 30 + e.name.length + e.payload.length, 0);
  const centralSize = prepared.reduce((sum, e) => sum + 46 + e.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(out.buffer);
  const offsets: number[] = [];
  let pos = 0;

  for (const entry of prepared) {
    offsets.push(pos);
    view.setUint32(pos, 0x04034b50, true);
    view.setUint16(pos + 4, 20, true);
    view.setUint16(pos + 6, UTF8_FLAG, true);
    view.setUint16(pos + 8, entry.method, true);
    view.setUint16(pos + 10, DOS_TIME, true);
    view.setUint16(pos + 12, DOS_DATE, true);
    view.setUint32(pos + 14, entry.crc, true);
    view.setUint32(pos + 18, entry.payload.length, true);
    view.setUint32(pos + 22, entry.data.length, true);
    view.setUint16(pos + 26, entry.name.length, true);
    view.setUint16(pos + 28, 0, true);
    out.set(entry.name, pos + 30);
    out.set(entry.payload, pos + 30 + entry.name.length);
    pos += 30 + entry.name.length + entry.payload.length;
  }

  const centralStart = pos;
  prepared.forEach((entry, index) => {
    view.setUint32(pos, 0x02014b50, true);
    view.setUint16(pos + 4, 20, true);
    view.setUint16(pos + 6, 20, true);
    view.setUint16(pos + 8, UTF8_FLAG, true);
    view.setUint16(pos + 10, entry.method, true);
    view.setUint16(pos + 12, DOS_TIME, true);
    view.setUint16(pos + 14, DOS_DATE, true);
    view.setUint32(pos + 16, entry.crc, true);
    view.setUint32(pos + 20, entry.payload.length, true);
    view.setUint32(pos + 24, entry.data.length, true);
    view.setUint16(pos + 28, entry.name.length, true);
    view.setUint16(pos + 30, 0, true);
    view.setUint16(pos + 32, 0, true);
    view.setUint16(pos + 34, 0, true);
    view.setUint16(pos + 36, 0, true);
    view.setUint32(pos + 38, 0, true);
    view.setUint32(pos + 42, offsets[index], true);
    out.set(entry.name, pos + 46);
    pos += 46 + entry.name.length;
  });

  view.setUint32(pos, 0x06054b50, true);
  view.setUint16(pos + 4, 0, true);
  view.setUint16(pos + 6, 0, true);
  view.setUint16(pos + 8, prepared.length, true);
  view.setUint16(pos + 10, prepared.length, true);
  view.setUint32(pos + 12, pos - centralStart, true);
  view.setUint32(pos + 16, centralStart, true);
  view.setUint16(pos + 20, 0, true);
  return out;
}
