/** 渲染进程一侧对 Electron 桌面壳桥接（window.web3dDesktop）的最小类型与安全解析。 */

export interface DesktopInfoLike {
  platform: string;
  versions: {
    app: string;
    electron: string;
    chrome: string;
    node: string;
  };
}

export interface DesktopBridgeLike {
  isDesktop: true;
  info: () => Promise<DesktopInfoLike>;
  openExternal?: (url: string) => Promise<boolean>;
}

/** 只接受由桌面壳 preload 注入且带 info() 的对象，避免页面里被任意对象冒充。 */
export function resolveDesktopBridge(candidate: unknown): DesktopBridgeLike | null {
  if (!candidate || typeof candidate !== 'object') return null;
  const bridge = candidate as Partial<DesktopBridgeLike>;
  if (bridge.isDesktop !== true || typeof bridge.info !== 'function') return null;
  return bridge as DesktopBridgeLike;
}

/** 浏览器里返回 null；在 Electron 桌面壳里返回桥接对象。 */
export function currentDesktopBridge(): DesktopBridgeLike | null {
  if (typeof window === 'undefined') return null;
  return resolveDesktopBridge((window as unknown as { web3dDesktop?: unknown }).web3dDesktop);
}
