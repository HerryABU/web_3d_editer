import { BrowserWindow } from 'electron';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  OffscreenPageOptions,
  OffscreenPageWindow,
  PageRenderHost,
  PdfPrintRequest,
  TempHtmlFile,
} from './page-render.ts';

/** 等待离屏页面完成两帧合成，避免 capturePage 拿到空白帧。 */
const WAIT_TWO_FRAMES = `new Promise((resolve) => {
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)));
  } else {
    setTimeout(() => resolve(true), 50);
  }
})`;

/**
 * Electron 宿主实现：隐藏 / 离屏 BrowserWindow + Chromium/Skia 原生渲染管线。
 * - PDF：webContents.printToPDF（矢量，文字可选）
 * - 缩略图：offscreen BrowserWindow + capturePage().toBitmap()（BGRA）
 * 窗口关闭安全隔离（sandbox + contextIsolation + 无 Node 集成），只加载写入临时目录的成品 HTML。
 */
export function createElectronPageRenderHost(): PageRenderHost {
  return {
    createWindow(options: OffscreenPageOptions): OffscreenPageWindow {
      const window = new BrowserWindow({
        show: false,
        width: options.width,
        height: options.height,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false,
          ...(options.offscreen ? { offscreen: true } : {}),
        },
      });
      return {
        async loadHtmlFile(filePath: string): Promise<void> {
          await window.loadFile(filePath);
          if (options.offscreen) {
            await window.webContents.executeJavaScript(WAIT_TWO_FRAMES, true);
          }
        },
        async printToPDF(request: PdfPrintRequest): Promise<Uint8Array> {
          const buffer = await window.webContents.printToPDF(request);
          return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
        },
        async captureBitmap(): Promise<{ width: number; height: number; bitmap: Uint8Array }> {
          const image = await window.webContents.capturePage();
          const size = image.getSize();
          const bitmap = image.toBitmap();
          return {
            width: size.width,
            height: size.height,
            bitmap: new Uint8Array(bitmap.buffer, bitmap.byteOffset, bitmap.byteLength),
          };
        },
        close(): void {
          if (!window.isDestroyed()) window.destroy();
        },
      };
    },
    async writeTempHtml(html: string): Promise<TempHtmlFile> {
      const dir = await mkdtemp(join(tmpdir(), 'web3d-page-render-'));
      const filePath = join(dir, 'page.html');
      await writeFile(filePath, html, 'utf8');
      return {
        filePath,
        cleanup: () => rm(dir, { recursive: true, force: true }),
      };
    },
  };
}
