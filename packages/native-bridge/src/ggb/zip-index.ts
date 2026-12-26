import type { ZipIndexEntry } from './types.ts';

function u16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}
function u32(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0);
}

/** 纯 TS ZIP 中央目录索引，语义与 rust-core.ggbZipIndex 一致。 */
export function ggbZipIndexFallback(bytes: Uint8Array): ZipIndexEntry[] {
  if (bytes.length < 22) throw new Error('不是有效的 ZIP：长度不足');
  const minEocd = Math.max(0, bytes.length - 22 - 65535);
  let eocd = -1;
  for (let pos = bytes.length - 22; pos >= minEocd; pos -= 1) {
    if (bytes[pos] === 0x50 && bytes[pos + 1] === 0x4b && bytes[pos + 2] === 0x05 && bytes[pos + 3] === 0x06) {
      if (pos + 22 + u16(bytes, pos + 20) === bytes.length) {
        eocd = pos;
        break;
      }
    }
  }
  if (eocd < 0) throw new Error('未找到 ZIP 中央目录结束记录（EOCD）');
  const count = u16(bytes, eocd + 10);
  const cdSize = u32(bytes, eocd + 12);
  const cdOffset = u32(bytes, eocd + 16);
  if (cdOffset + cdSize > bytes.length) throw new Error('ZIP 中央目录超出文件范围');

  const entries: ZipIndexEntry[] = [];
  const decoder = new TextDecoder('utf-8');
  let pos = cdOffset;
  for (let index = 0; index < count; index += 1) {
    if (pos + 46 > bytes.length || u32(bytes, pos) !== 0x02014b50) throw new Error('ZIP 中央目录记录损坏');
    const method = u16(bytes, pos + 10);
    const crc32 = u32(bytes, pos + 16);
    const compressedSize = u32(bytes, pos + 20);
    const uncompressedSize = u32(bytes, pos + 24);
    const nameLen = u16(bytes, pos + 28);
    const extraLen = u16(bytes, pos + 30);
    const commentLen = u16(bytes, pos + 32);
    const localHeaderOffset = u32(bytes, pos + 42);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      throw new Error('暂不支持 ZIP64 条目');
    }
    const nameStart = pos + 46;
    if (nameStart + nameLen > bytes.length) throw new Error('ZIP 文件名超出文件范围');
    entries.push({
      path: decoder.decode(bytes.subarray(nameStart, nameStart + nameLen)),
      method, compressedSize, uncompressedSize, crc32, localHeaderOffset,
    });
    pos = nameStart + nameLen + extraLen + commentLen;
  }
  return entries;
}
