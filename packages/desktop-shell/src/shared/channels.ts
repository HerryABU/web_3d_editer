/** 主进程与预加载脚本共享的 IPC 频道名与桥接类型。 */
export const DESKTOP_CHANNELS = {
  info: 'web3d:desktop:info',
  minimize: 'web3d:desktop:minimize',
  toggleMaximize: 'web3d:desktop:toggle-maximize',
  close: 'web3d:desktop:close',
  openExternal: 'web3d:desktop:open-external',
  vendorWasm: 'web3d:desktop:vendor-wasm',
} as const;

export type DesktopChannel = (typeof DESKTOP_CHANNELS)[keyof typeof DESKTOP_CHANNELS];

export interface DesktopVersions {
  app: string;
  electron: string;
  chrome: string;
  node: string;
}

export interface DesktopInfo {
  platform: string;
  versions: DesktopVersions;
}

/** 渲染进程里 `window.web3dDesktop` 的形状（由 preload 通过 contextBridge 注入）。 */
export interface DesktopBridge {
  isDesktop: true;
  info: () => Promise<DesktopInfo>;
  minimize: () => void;
  toggleMaximize: () => void;
  close: () => void;
  openExternal: (url: string) => Promise<boolean>;
  /** 读取编辑器产物里的 esbuild.wasm（file:// 下 fetch 不可用，桌面壳直接读盘返回字节） */
  readVendorWasm: () => Promise<Uint8Array | null>;
}
