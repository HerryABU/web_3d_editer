/** 把 Uint8Array 复制成独立的 ArrayBuffer（Blob/Response 需要非共享缓冲）。 */
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function pump(bytes: Uint8Array, transform: unknown): Promise<Uint8Array> {
  const pair = transform as unknown as ReadableWritablePair<Uint8Array, Uint8Array>;
  const stream = new Blob([toArrayBuffer(bytes)]).stream().pipeThrough(pair);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** raw deflate 压缩（ZIP 方法 8）；运行环境不支持时返回 null，由调用方回退 store。 */
export async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    return await pump(bytes, new CompressionStream('deflate-raw'));
  } catch {
    return null;
  }
}

/** raw deflate 解压（ZIP 方法 8）；依赖 Web Streams 的 DecompressionStream。 */
export async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前运行环境不支持 deflate 解压（缺少 DecompressionStream），无法读取压缩的 .ggb 文件');
  }
  try {
    return await pump(bytes, new DecompressionStream('deflate-raw'));
  } catch (error) {
    throw new Error(`ZIP 条目解压失败：${error instanceof Error ? error.message : String(error)}`);
  }
}
