import { inflateRaw } from './deflate.ts';

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;

/** 从 ZIP 末尾向前查找 EOCD（中央目录结束记录），找不到返回 -1。 */
function findEndOfCentralDirectory(bytes: Uint8Array, view: DataView): number {
  const minEocd = 22;
  if (bytes.length < minEocd) return -1;
  const start = Math.max(0, bytes.length - minEocd - 0xffff);
  for (let pos = bytes.length - minEocd; pos >= start; pos -= 1) {
    if (view.getUint32(pos, true) === SIG_EOCD) return pos;
  }
  return -1;
}

/**
 * 读取 ZIP 中央目录并解出所有条目（支持 store 与 deflate，按中央目录中的大小解码，
 * 因而兼容带 data descriptor 的条目）。返回保持文件顺序的 Map。
 */
export async function readZipEntries(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEndOfCentralDirectory(bytes, view);
  if (eocd < 0) throw new Error('不是有效的 ZIP / .ggb 文件（缺少 ZIP 结束记录）');
  const count = view.getUint16(eocd + 10, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map<string, Uint8Array>();
  let pos = centralOffset;
  for (let index = 0; index < count; index += 1) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== SIG_CENTRAL) {
      throw new Error(`ZIP 中央目录第 ${index + 1} 条记录损坏`);
    }
    const flags = view.getUint16(pos + 8, true);
    const method = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLength = view.getUint16(pos + 28, true);
    const extraLength = view.getUint16(pos + 30, true);
    const commentLength = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLength));
    pos += 46 + nameLength + extraLength + commentLength;

    if (flags & 0x0001) throw new Error(`不支持加密的 ZIP 条目：${name}`);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      throw new Error(`不支持 ZIP64 条目：${name}`);
    }
    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== SIG_LOCAL) {
      throw new Error(`ZIP 条目本地头损坏：${name}`);
    }
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) throw new Error(`ZIP 条目数据越界：${name}`);
    const raw = bytes.subarray(dataStart, dataEnd);

    let data: Uint8Array;
    if (method === 0) data = raw.slice();
    else if (method === 8) data = await inflateRaw(raw);
    else throw new Error(`不支持的 ZIP 压缩方式 ${method}：${name}`);
    entries.set(name, data);
  }
  return entries;
}

/** 读取 ZIP 中某个文本条目（找不到返回 null）。 */
export async function readZipText(bytes: Uint8Array, path: string): Promise<string | null> {
  const entries = await readZipEntries(bytes);
  const data = entries.get(path);
  return data ? new TextDecoder('utf-8').decode(data) : null;
}

/** 判断字节流是否以 ZIP 本地文件头开始（.ggb 是 ZIP 容器）。 */
export function looksLikeZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}
