/**
 * 编辑器侧读取 vendor 运行时资源（导出 3D HTML 用）：
 * - Electron 桌面壳：走 preload 白名单 IPC（file:// 下 fetch 不可用）
 * - 浏览器 / 开发服务器：相对路径 fetch ./vendor/<file>
 */
import { currentDesktopBridge, type DesktopBridgeLike } from './desktop-bridge.ts';

export async function loadVendorBytes(
  name: string,
  bridge: DesktopBridgeLike | null = currentDesktopBridge(),
): Promise<Uint8Array> {
  if (bridge?.readVendorAsset) {
    const raw = await bridge.readVendorAsset(name);
    if (!raw) throw new Error(`桌面壳未返回 vendor 资源：${name}`);
    return raw instanceof Uint8Array ? raw : new Uint8Array(raw as ArrayBuffer);
  }
  const response = await fetch(`./vendor/${encodeURIComponent(name)}`);
  if (!response.ok) throw new Error(`读取 vendor 资源失败：${name}（HTTP ${response.status}）`);
  return new Uint8Array(await response.arrayBuffer());
}

const decoder = new TextDecoder();

export async function loadVendorText(
  name: string,
  bridge?: DesktopBridgeLike | null,
): Promise<string> {
  return decoder.decode(await loadVendorBytes(name, bridge));
}

/** 二进制 → base64（分块避免 apply 参数过多栈溢出；babylon+物理时内联 havok.wasm 用）。 */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    const slice = bytes.subarray(offset, offset + chunk);
    binary += String.fromCharCode.apply(null, slice as unknown as number[]);
  }
  return btoa(binary);
}

export async function loadVendorBase64(
  name: string,
  bridge?: DesktopBridgeLike | null,
): Promise<string> {
  return bytesToBase64(await loadVendorBytes(name, bridge));
}
