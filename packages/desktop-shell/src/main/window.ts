import { BrowserWindow, shell } from 'electron';
import type { RendererTarget } from './loader.ts';
import { buildMainWindowOptions } from './window-options.ts';

export interface MainWindowParams {
  preloadPath: string;
  target: RendererTarget;
  title?: string;
}

function isExternalUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/**
 * 创建主窗口并加载渲染目标：
 * - 只允许停留在编辑器自身（开发服务器前缀或本地 file://）；
 * - 外部链接交给系统浏览器打开，不在 Electron 内新开窗口。
 */
export function createMainWindow(params: MainWindowParams): BrowserWindow {
  const window = new BrowserWindow(buildMainWindowOptions({ preloadPath: params.preloadPath, title: params.title }));
  window.once('ready-to-show', () => window.show());
  window.webContents.on('did-finish-load', () => {
    console.log('[web3d-desktop] renderer loaded');
  });
  window.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedUrl) => {
    console.error(`[web3d-desktop] renderer failed to load (${errorCode} ${errorDescription}) ${validatedUrl}`);
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  window.webContents.on('will-navigate', (event, url) => {
    const allowed = params.target.kind === 'url'
      ? url.startsWith(params.target.url) || url.startsWith('http://127.0.0.1:5173') || url.startsWith('http://localhost:5173')
      : url.startsWith('file://');
    if (!allowed) {
      event.preventDefault();
      if (isExternalUrl(url)) void shell.openExternal(url);
    }
  });

  if (params.target.kind === 'url') void window.loadURL(params.target.url);
  else void window.loadFile(params.target.file);
  return window;
}
