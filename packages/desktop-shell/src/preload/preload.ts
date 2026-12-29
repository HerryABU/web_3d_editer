import { contextBridge, ipcRenderer } from 'electron';
import {
  DESKTOP_CHANNELS,
  type DesktopBridge,
  type DesktopCompileResult,
  type DesktopGgbImport,
  type DesktopNativeBundleResult,
  type DesktopNativeCompileResult,
  type DesktopInfo,
  type DesktopNativeLayer,
  type DesktopPdfOptions,
  type DesktopThumbnail,
  type DesktopThumbnailOptions,
} from '../shared/channels.ts';

/** 只向页面暴露最小桌面桥：版本信息、外链打开与窗口控制，不暴露 Node / ipcRenderer 原语。 */
const bridge: DesktopBridge = {
  isDesktop: true,
  kernelServerUrl: process.env.WEB3D_KERNEL_SERVER_URL || '',
  info: () => ipcRenderer.invoke(DESKTOP_CHANNELS.info) as Promise<DesktopInfo>,
  minimize: () => ipcRenderer.send(DESKTOP_CHANNELS.minimize),
  toggleMaximize: () => ipcRenderer.send(DESKTOP_CHANNELS.toggleMaximize),
  close: () => ipcRenderer.send(DESKTOP_CHANNELS.close),
  openExternal: (url: string) => ipcRenderer.invoke(DESKTOP_CHANNELS.openExternal, url) as Promise<boolean>,
  renderPdf: (html: string, options?: DesktopPdfOptions) => ipcRenderer.invoke(DESKTOP_CHANNELS.renderPdf, html, options) as Promise<Uint8Array | null>,
  readVendorAsset: (file: string) => ipcRenderer.invoke(DESKTOP_CHANNELS.vendorAsset, file) as Promise<Uint8Array | null>,
  renderThumbnail: (html: string, options?: DesktopThumbnailOptions) => ipcRenderer.invoke(DESKTOP_CHANNELS.renderThumbnail, html, options) as Promise<DesktopThumbnail | null>,
  nativeInfo: () => ipcRenderer.invoke(DESKTOP_CHANNELS.nativeInfo) as Promise<DesktopNativeLayer[]>,
  importGgb: (bytes: Uint8Array) => ipcRenderer.invoke(DESKTOP_CHANNELS.importGgb, bytes) as Promise<DesktopGgbImport | null>,
  compileProject: (files, framework) => ipcRenderer.invoke(DESKTOP_CHANNELS.compileProject, files, framework) as Promise<DesktopCompileResult | null>,
  compileSource: (source) => ipcRenderer.invoke(DESKTOP_CHANNELS.compileSource, source) as Promise<DesktopNativeCompileResult | null>,
  bundleVirtual: (files, entry) => ipcRenderer.invoke(DESKTOP_CHANNELS.bundleVirtual, files, entry) as Promise<DesktopNativeBundleResult | null>,
  fetchUrlHtml: (url: string) => ipcRenderer.invoke(DESKTOP_CHANNELS.fetchUrlHtml, url) as Promise<{ html: string; finalUrl: string; status: number; bytes: number } | null>,
  parseHtmlAst: (source: string, fragment?: boolean) => ipcRenderer.invoke(DESKTOP_CHANNELS.parseHtmlAst, source, fragment),
  editHtmlAst: (source: string, edit: unknown, fragment?: boolean) => ipcRenderer.invoke(DESKTOP_CHANNELS.editHtmlAst, source, edit, fragment),
  codeTokenize: (source: string, languageOrPath?: string, maxTokens?: number) => ipcRenderer.invoke(DESKTOP_CHANNELS.codeTokenize, source, languageOrPath, maxTokens),
  codeAstGenerate: (input: unknown) => ipcRenderer.invoke(DESKTOP_CHANNELS.codeAstGenerate, input),
  codeTokenReemit: (source: string, languageOrPath?: string, mode?: number) => ipcRenderer.invoke(DESKTOP_CHANNELS.codeTokenReemit, source, languageOrPath, mode),
  readSourceDirectory: (dirPath: string, options?: Record<string, unknown>) => ipcRenderer.invoke(DESKTOP_CHANNELS.readSourceDirectory, dirPath, options),
  pickSourceDirectory: (options?: Record<string, unknown>) => ipcRenderer.invoke(DESKTOP_CHANNELS.pickSourceDirectory, options),
  checkGithubRelease: () => ipcRenderer.invoke(DESKTOP_CHANNELS.checkGithubRelease),
  downloadGithubRelease: () => ipcRenderer.invoke(DESKTOP_CHANNELS.downloadGithubRelease),
  installGithubRelease: (filePath: string) => ipcRenderer.invoke(DESKTOP_CHANNELS.installGithubRelease, filePath) as Promise<boolean>,
  openSceneEditor: (scene, title) => ipcRenderer.invoke(DESKTOP_CHANNELS.openSceneEditor, scene, title) as Promise<boolean>,
  setSceneEditorDirty: (dirty) => ipcRenderer.send(DESKTOP_CHANNELS.sceneEditorDirty, dirty),
  commitSceneEditor: (scene) => ipcRenderer.send(DESKTOP_CHANNELS.sceneEditorCommit, scene),
  onSceneEditorInit: (handler) => {
    const listener = (_event: unknown, scene: unknown, title?: string) => handler(scene, title);
    ipcRenderer.on(DESKTOP_CHANNELS.sceneEditorInit, listener);
    return () => ipcRenderer.removeListener(DESKTOP_CHANNELS.sceneEditorInit, listener);
  },
  onSceneEditorSaveRequest: (handler) => {
    const listener = () => handler();
    ipcRenderer.on(DESKTOP_CHANNELS.sceneEditorSaveRequest, listener);
    return () => ipcRenderer.removeListener(DESKTOP_CHANNELS.sceneEditorSaveRequest, listener);
  },
  onSceneEditorCommit: (handler) => {
    const listener = (_event: unknown, scene: unknown) => handler(scene);
    ipcRenderer.on(DESKTOP_CHANNELS.sceneEditorCommitEvent, listener);
    return () => ipcRenderer.removeListener(DESKTOP_CHANNELS.sceneEditorCommitEvent, listener);
  },
};

contextBridge.exposeInMainWorld('web3dDesktop', bridge);
