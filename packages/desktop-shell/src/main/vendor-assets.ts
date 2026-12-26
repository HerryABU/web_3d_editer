import { readFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

/** 允许渲染进程按需读取的编译用 wasm 白名单（只读，不允许任意路径）。 */
export const VENDOR_WASM_FILES = ['esbuild.wasm'] as const;

/** 导出 3D HTML 时读取的 3D 运行时资源白名单：引擎 bundle 与物理引擎 wasm。 */
export const VENDOR_ASSET_FILES = ['three.mjs', 'babylon.mjs', 'rapier.mjs', 'havok.mjs', 'havok.wasm'] as const;
export type VendorWasmFile = (typeof VENDOR_WASM_FILES)[number];
export type VendorAssetFile = (typeof VENDOR_ASSET_FILES)[number];

function resolveVendorFilePath(editorDistDir: string, file: string, allowed: readonly string[]): string {
  if (!allowed.includes(file)) throw new Error(`Unsupported vendor asset: ${file}`);
  const vendorDir = resolve(editorDistDir, 'vendor');
  const target = resolve(join(vendorDir, file));
  if (!target.startsWith(vendorDir + sep)) {
    throw new Error('Vendor asset path escapes vendor directory');
  }
  return target;
}

/** 解析编辑器产物目录下 vendor/<file> 的安全路径，拒绝白名单之外的名称。 */
export function resolveVendorWasmPath(editorDistDir: string, file: string = 'esbuild.wasm'): string {
  return resolveVendorFilePath(editorDistDir, file, VENDOR_WASM_FILES);
}

/** 解析 3D 运行时资源（引擎 bundle / wasm）的安全路径，拒绝白名单之外的名称。 */
export function resolveVendorAssetPath(editorDistDir: string, file: string): string {
  return resolveVendorFilePath(editorDistDir, file, VENDOR_ASSET_FILES);
}

async function readVendorBytes(target: string): Promise<Uint8Array> {
  const bytes = await readFile(target);
  return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** 读取 vendor wasm 字节供渲染进程编译为 WebAssembly.Module（file:// 下无法 fetch，改走桌面桥）。 */
export async function readVendorWasm(editorDistDir: string, file: string = 'esbuild.wasm'): Promise<Uint8Array> {
  return readVendorBytes(resolveVendorWasmPath(editorDistDir, file));
}

/** 读取 3D 运行时资源字节（导出 3D HTML 时内联或随包写入 vendor/）。 */
export async function readVendorAsset(editorDistDir: string, file: string): Promise<Uint8Array> {
  return readVendorBytes(resolveVendorAssetPath(editorDistDir, file));
}
