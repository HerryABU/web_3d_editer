import type { BrowserWindow, IpcMain } from 'electron';
import { DESKTOP_CHANNELS, type DesktopInfo, type DesktopVersions } from '../shared/channels.ts';

export interface DesktopIpcOptions {
  getWindow: () => BrowserWindow | null;
  versions: DesktopVersions;
  openExternal: (url: string) => void;
  /** 读取 vendor wasm 字节；未注入时返回 null，渲染进程回退到 URL 加载 */
  readVendorWasm?: () => Promise<Uint8Array>;
  /** 依赖注入，便于在无 Electron 运行时的单测里验证频道行为 */
  ipc: Pick<IpcMain, 'handle' | 'on'>;
}

function isHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value);
}

/** 注册桌面壳的 IPC：应用信息、外链打开与窗口控制（最小权限）。 */
export function registerDesktopIpc(options: DesktopIpcOptions): void {
  const { ipc } = options;

  ipc.handle(DESKTOP_CHANNELS.info, (): DesktopInfo => ({
    platform: process.platform,
    versions: options.versions,
  }));

  ipc.handle(DESKTOP_CHANNELS.openExternal, (_event: unknown, url: unknown): boolean => {
    if (!isHttpUrl(url)) return false;
    options.openExternal(url);
    return true;
  });

  ipc.handle(DESKTOP_CHANNELS.vendorWasm, async (): Promise<Uint8Array | null> => {
    if (!options.readVendorWasm) return null;
    return options.readVendorWasm();
  });

  ipc.on(DESKTOP_CHANNELS.minimize, () => options.getWindow()?.minimize());
  ipc.on(DESKTOP_CHANNELS.toggleMaximize, () => {
    const window = options.getWindow();
    if (!window) return;
    if (window.isMaximized()) window.unmaximize();
    else window.maximize();
  });
  ipc.on(DESKTOP_CHANNELS.close, () => options.getWindow()?.close());
}
