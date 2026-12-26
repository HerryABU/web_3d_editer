import { contextBridge, ipcRenderer } from 'electron';
import { DESKTOP_CHANNELS, type DesktopBridge, type DesktopInfo, type DesktopPdfOptions } from '../shared/channels.ts';

/** 只向页面暴露最小桌面桥：版本信息、外链打开与窗口控制，不暴露 Node / ipcRenderer 原语。 */
const bridge: DesktopBridge = {
  isDesktop: true,
  info: () => ipcRenderer.invoke(DESKTOP_CHANNELS.info) as Promise<DesktopInfo>,
  minimize: () => ipcRenderer.send(DESKTOP_CHANNELS.minimize),
  toggleMaximize: () => ipcRenderer.send(DESKTOP_CHANNELS.toggleMaximize),
  close: () => ipcRenderer.send(DESKTOP_CHANNELS.close),
  openExternal: (url: string) => ipcRenderer.invoke(DESKTOP_CHANNELS.openExternal, url) as Promise<boolean>,
  readVendorWasm: () => ipcRenderer.invoke(DESKTOP_CHANNELS.vendorWasm) as Promise<Uint8Array | null>,
  renderPdf: (html: string, options?: DesktopPdfOptions) => ipcRenderer.invoke(DESKTOP_CHANNELS.renderPdf, html, options) as Promise<Uint8Array | null>,
};

contextBridge.exposeInMainWorld('web3dDesktop', bridge);
