import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';
import { createElectronPageRenderHost } from './electron-page-render-host.ts';
import { registerDesktopIpc } from './ipc.ts';
import { describeRendererTarget, resolveRendererTarget } from './loader.ts';
import { buildMenuTemplate, type MenuAction } from './menu.ts';
import { resolveDesktopPaths } from './paths.ts';
import { attachDesktopProbe } from './probe.ts';
import { renderHtmlToPdf } from './page-render.ts';
import { createMainWindow } from './window.ts';
import { readVendorWasm } from './vendor-assets.ts';

let mainWindow: BrowserWindow | null = null;

function showAbout(): void {
  const detail = `Electron ${process.versions.electron} · Chromium ${process.versions.chrome} · Node ${process.versions.node}`;
  const options = { type: 'info' as const, title: '关于 Web3D Studio', message: 'Web3D Studio 桌面壳', detail };
  if (mainWindow) void dialog.showMessageBox(mainWindow, options);
  else void dialog.showMessageBox(options);
}

function handleMenuAction(action: MenuAction): void {
  if (action === 'about') showAbout();
}

function resolvePaths() {
  return resolveDesktopPaths({
    moduleDir: __dirname,
    env: process.env,
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
  });
}

function openMainWindow(): void {
  const paths = resolvePaths();
  const target = resolveRendererTarget({ devServerUrl: paths.devServerUrl, editorDistDir: paths.editorDistDir });
  console.log(`[web3d-desktop] loading renderer: ${describeRendererTarget(target)}`);
  mainWindow = createMainWindow({ preloadPath: paths.preloadPath, target });
  mainWindow.on('closed', () => { mainWindow = null; });
  if (process.env.WEB3D_DESKTOP_SMOKE === '1' && mainWindow) {
    const window = mainWindow;
    attachDesktopProbe(
      window,
      (result) => {
        console.log(`[web3d-desktop] probe ${JSON.stringify(result)}`);
        setTimeout(() => app.quit(), 300);
      },
      (error) => {
        console.error('[web3d-desktop] probe failed', error);
        app.exit(1);
      },
    );
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  void app.whenReady().then(() => {
    const paths = resolvePaths();
    registerDesktopIpc({
      ipc: ipcMain,
      getWindow: () => mainWindow,
      readVendorWasm: () => readVendorWasm(paths.editorDistDir),
      renderPdf: (html, pdfOptions) => renderHtmlToPdf(html, createElectronPageRenderHost(), pdfOptions),
      versions: {
        app: app.getVersion(),
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
      },
      openExternal: (url) => { void shell.openExternal(url); },
    });
    const menuTemplate = buildMenuTemplate({ platform: process.platform, onAction: handleMenuAction });
    Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate as MenuItemConstructorOptions[]));
    openMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) openMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
