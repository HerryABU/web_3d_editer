import { readFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

/** 允许渲染进程按需读取的 vendor 资源白名单（只读，不允许任意路径）。 */
export const VENDOR_WASM_FILES = ['esbuild.wasm'] as const;
export type VendorWasmFile = (typeof VENDOR_WASM_FILES)[number];

/** 解析编辑器产物目录下 vendor/<file> 的安全路径，拒绝白名单之外的名称。 */
export function resolveVendorWasmPath(editorDistDir: string, file: string = 'esbuild.wasm'): string {
  if (!(VENDOR_WASM_FILES as readonly string[]).includes(file)) {
    throw new Error(`Unsupported vendor asset: ${file}`);
  }
  const vendorDir = resolve(editorDistDir, 'vendor');
  const target = resolve(join(vendorDir, file));
  if (!target.startsWith(vendorDir + sep)) {
    throw new Error('Vendor asset path escapes vendor directory');
  }
  return target;
}

/** 读取 vendor wasm 字节供渲染进程编译为 WebAssembly.Module（file:// 下无法 fetch，改走桌面桥）。 */
export async function readVendorWasm(editorDistDir: string, file: string = 'esbuild.wasm'): Promise<Uint8Array> {
  const bytes = await readFile(resolveVendorWasmPath(editorDistDir, file));
  return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
