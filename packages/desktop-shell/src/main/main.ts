import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';
// 桌面主进程由 esbuild 直接打包，走相对路径不依赖 node_modules workspace 链接
import { createNativeRuntime } from '../../../native-bridge/src/index.ts';
import { bundleVirtualNative, compileSourceNative } from './compiler.ts';
import { createElectronPageRenderHost } from './electron-page-render-host.ts';
import { importGgbWithRuntime } from './ggb-loader.ts';
import { registerDesktopIpc } from './ipc.ts';
import { describeRendererTarget, resolveRendererTarget } from './loader.ts';
import { buildMenuTemplate, type MenuAction } from './menu.ts';
import { resolveDesktopPaths } from './paths.ts';
import { attachDesktopProbe } from './probe.ts';
import { renderHtmlThumbnail, renderHtmlToPdf } from './page-render.ts';
import { createSceneEditorWindow } from './scene-window.ts';
import { compileGeneratedProject } from './vite-runtime.ts';
import { createMainWindow } from './window.ts';
import { DESKTOP_CHANNELS } from '../shared/channels.ts';
import { createAstKernel } from './ast-kernel.ts';
import { createCodeIntelKernel } from './code-intel-kernel.ts';
import { readSourceDirectory } from './directory-importer.ts';
import { checkGithubRelease, downloadGithubRelease, installGithubRelease, type GithubReleaseInfo } from './github-updater.ts';
import { fetchUrlHtml } from './html-fetch.ts';
import { readVendorAsset } from './vendor-assets.ts';
import { startKernelHttpServer, type RunningKernelHttpServer } from '../server/kernel-http-server.ts';

let mainWindow: BrowserWindow | null = null;
let sceneEditorWindow: BrowserWindow | null = null;
let embeddedKernelServer: RunningKernelHttpServer | null = null;

/** 解析独立服务器命令行参数：--server [--port=8787] [--host=0.0.0.0]（或 WEB3D_SERVER_MODE=1）。 */
function parseServerCliOptions(argv: string[], env: Record<string, string | undefined>): { enabled: boolean; port: number; host: string } {
  const enabled = argv.includes('--server') || env.WEB3D_SERVER_MODE === '1';
  let port = Number(env.WEB3D_SERVER_PORT || 8787);
  let host = env.WEB3D_SERVER_HOST || '0.0.0.0';
  for (const arg of argv) {
    if (arg.startsWith('--port=')) {
      const n = Number(arg.slice('--port='.length));
      if (Number.isInteger(n) && n >= 0 && n <= 65535) port = n;
    } else if (arg.startsWith('--host=')) {
      const h = arg.slice('--host='.length).trim();
      if (h) host = h;
    }
  }
  return { enabled, port, host };
}

const cliServer = parseServerCliOptions(process.argv, process.env);
let cachedRelease: GithubReleaseInfo | null = null;

function createUpdater() {
  const options = { currentVersion: app.getVersion(), platform: process.platform };
  return {
    check: async () => {
      cachedRelease = await checkGithubRelease(options);
      return cachedRelease;
    },
    download: async () => {
      const info = cachedRelease?.updateAvailable ? cachedRelease : await checkGithubRelease(options);
      cachedRelease = info;
      if (!info.updateAvailable) return null;
      return downloadGithubRelease(info);
    },
    install: (filePath: string) => installGithubRelease(filePath, process.platform, {
      quit: () => app.quit(),
      openFile: (file) => shell.openPath(file),
    }),
  };
}

function showAbout(): void {
  const detail = `Electron ${process.versions.electron} · Chromium ${process.versions.chrome} · Node ${process.versions.node}\nLicense: AGPL-3.0`;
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

const hasSingleInstanceLock = cliServer.enabled ? true : app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  void app.whenReady().then(async () => {
    const pathsForServer = resolvePaths();
    const serverRuntime = createNativeRuntime({ loader: { nativeRoot: pathsForServer.nativeRoot } });
    const sharedServerKernel = createCodeIntelKernel(serverRuntime);
    if (cliServer.enabled) {
      // 独立服务器模式（非 WASM 服务器处理模式）：直接托管编辑器前端与原生内核 API，不打开桌面窗口
      embeddedKernelServer = await startKernelHttpServer({
        editorDistDir: pathsForServer.editorDistDir,
        nativeRoot: pathsForServer.nativeRoot,
        wasmDir: pathsForServer.wasmDir,
        host: cliServer.host,
        port: cliServer.port,
        kernel: sharedServerKernel,
      });
      console.log(`[web3d-server] 非 WASM 原生计算服务器已启动: ${embeddedKernelServer.url}（绑定 ${cliServer.host}:${embeddedKernelServer.port}）`);
      console.log(`[web3d-server] 局域网/浏览器访问编辑器首页: ${embeddedKernelServer.url}/`);
      process.env.WEB3D_DISABLE_AUTO_UPDATE = '1';
      app.on('before-quit', () => {
        if (embeddedKernelServer) void embeddedKernelServer.close();
      });
      return;
    }

    // 桌面模式：内嵌本地回环非 WASM 内核服务器，支持安装包内一键切换「服务器·用户处理(WASM)」与「服务器·服务器处理(原生)」
    try {
      embeddedKernelServer = await startKernelHttpServer({
        editorDistDir: pathsForServer.editorDistDir,
        nativeRoot: pathsForServer.nativeRoot,
        wasmDir: pathsForServer.wasmDir,
        host: '127.0.0.1',
        port: Number(process.env.WEB3D_KERNEL_SERVER_PORT || 0),
        kernel: sharedServerKernel,
      });
      process.env.WEB3D_KERNEL_SERVER_URL = embeddedKernelServer.url;
      console.log(`[web3d-desktop] embedded kernel http server ready: ${embeddedKernelServer.url}`);
    } catch (err) {
      console.error('[web3d-desktop] failed to start embedded kernel http server', err);
    }
    const paths = resolvePaths();
    const sceneTarget = resolveRendererTarget({ devServerUrl: paths.devServerUrl, editorDistDir: paths.editorDistDir });
    const nativeRuntime = createNativeRuntime({ loader: { nativeRoot: paths.nativeRoot } });
    const layers = nativeRuntime.describe();
    const layerSummary = layers
      .map((layer) => `${layer.name}=${layer.loaded ? (layer.version || 'loaded') : `fallback(${layer.error || 'missing'})`}`)
      .join(', ');
    console.log(`[web3d-desktop] native layers: ${layerSummary}`);
    registerDesktopIpc({
      ipc: ipcMain,
      getWindow: () => mainWindow,
      readVendorAsset: (file) => readVendorAsset(paths.editorDistDir, file),
      renderPdf: (html, pdfOptions) => renderHtmlToPdf(html, createElectronPageRenderHost(), pdfOptions),
      renderThumbnail: (html, thumbnailOptions) => renderHtmlThumbnail(html, createElectronPageRenderHost(), nativeRuntime, thumbnailOptions),
      nativeInfo: () => nativeRuntime.describe(),
      importGgb: (bytes) => importGgbWithRuntime(bytes, nativeRuntime),
      compileProject: (files, framework) => compileGeneratedProject(files, framework),
      compileSource: (source) => compileSourceNative(source, nativeRuntime),
      bundleVirtual: (files, entry) => bundleVirtualNative(files, entry, nativeRuntime),
      astKernel: (() => {
        const kernel = createAstKernel(nativeRuntime);
        return {
          parse: (source: string, fragment?: boolean) => kernel.parse(source, fragment),
          edit: (source: string, edit: unknown, fragment?: boolean) => kernel.edit(source, edit as Parameters<typeof kernel.edit>[1], fragment),
        };
      })(),
      codeIntel: (() => {
        const kernel = createCodeIntelKernel(nativeRuntime);
        return { tokenize: kernel.tokenize, generateHtml: kernel.generateHtml, reemit: kernel.reemit };
      })(),
      readSourceDirectory: (dirPath, opts) => readSourceDirectory(dirPath, opts),
      pickSourceDirectory: async (opts) => {
        const title = '选择要导入的源码文件夹（默认包含 .git / node_modules / 点目录）';
        const picked = mainWindow
          ? await dialog.showOpenDialog(mainWindow, { title, properties: ['openDirectory'] })
          : await dialog.showOpenDialog({ title, properties: ['openDirectory'] });
        if (picked.canceled || !picked.filePaths[0]) return null;
        return readSourceDirectory(picked.filePaths[0], opts);
      },
      fetchUrlHtml: (url) => fetchUrlHtml(url),
      versions: {
        app: app.getVersion(),
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
      },
      openExternal: (url) => { void shell.openExternal(url); },
      openSceneEditor: (scene, title) => {
        if (sceneEditorWindow && !sceneEditorWindow.isDestroyed()) {
          sceneEditorWindow.focus();
          return true;
        }
        sceneEditorWindow = createSceneEditorWindow({
          preloadPath: paths.preloadPath,
          target: sceneTarget,
          parent: mainWindow,
          initialScene: scene,
          title,
          onCommit: (nextScene) => {
            mainWindow?.webContents.send(DESKTOP_CHANNELS.sceneEditorCommitEvent, nextScene);
          },
        });
        sceneEditorWindow.once('closed', () => { sceneEditorWindow = null; });
        return true;
      },
      updater: createUpdater(),
    });
    const menuTemplate = buildMenuTemplate({ platform: process.platform, onAction: handleMenuAction });
    Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate as MenuItemConstructorOptions[]));
    openMainWindow();
    if (process.env.WEB3D_DISABLE_AUTO_UPDATE !== '1') {
      setTimeout(() => {
        void checkGithubRelease({ currentVersion: app.getVersion(), platform: process.platform })
          .then((info) => {
            cachedRelease = info;
            if (info.updateAvailable) console.log(`[web3d-desktop] GitHub Release 更新可用：${info.version}（${info.asset?.name || '无安装包'}）`);
          })
          .catch(() => { /* 离线或限流时静默跳过，用户可手动检查 */ });
      }, 5000);
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) openMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (cliServer.enabled) return;
    if (process.platform !== 'darwin') app.quit();
  });
}
