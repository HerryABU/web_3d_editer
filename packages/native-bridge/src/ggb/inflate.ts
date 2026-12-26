const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let crc = i;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
    table[i] = crc >>> 0;
  }
  return table;
})();

/** 纯 TS CRC-32（IEEE 多项式 0xedb88320），语义与 zlib crc32 一致。 */
export function zipCrc32Fallback(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/** 纯 TS raw DEFLATE 解压（DecompressionStream），原生 C++ inflateRaw 不可用时的回退。 */
export async function inflateRawFallback(bytes: Uint8Array): Promise<Uint8Array> {
  const transform = new DecompressionStream('deflate-raw');
  const pair = transform as unknown as ReadableWritablePair<Uint8Array, Uint8Array>;
  const stream = new Blob([toArrayBuffer(bytes)]).stream().pipeThrough(pair);
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}
