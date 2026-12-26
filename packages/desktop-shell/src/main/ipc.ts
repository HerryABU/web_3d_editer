import type { BrowserWindow, IpcMain } from 'electron';
import { DESKTOP_CHANNELS, type DesktopInfo, type DesktopVersions } from '../shared/channels.ts';
import type { HtmlPdfOptions, PdfPageSize } from './page-render.ts';

export interface DesktopIpcOptions {
  getWindow: () => BrowserWindow | null;
  versions: DesktopVersions;
  openExternal: (url: string) => void;
  /** 读取 vendor wasm 字节；未注入时返回 null，渲染进程回退到 URL 加载 */
  readVendorWasm?: () => Promise<Uint8Array>;
  /** 把成品 HTML 输出为 PDF；未注入时 IPC 返回 null（无 Electron 单测环境） */
  renderPdf?: (html: string, options: HtmlPdfOptions) => Promise<Uint8Array>;
  /** 依赖注入，便于在无 Electron 运行时的单测里验证频道行为 */
  ipc: Pick<IpcMain, 'handle' | 'on'>;
}

function isHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value);
}

const PDF_PAGE_SIZES: readonly PdfPageSize[] = ['A3', 'A4', 'A5', 'Legal', 'Letter', 'Tabloid'];

/** 只接受白名单字段与类型，过滤渲染进程传来的任意对象。 */
function sanitizePdfOptions(raw: unknown): HtmlPdfOptions {
  if (!raw || typeof raw !== 'object') return {};
  const input = raw as Record<string, unknown>;
  const options: HtmlPdfOptions = {};
  if (typeof input.landscape === 'boolean') options.landscape = input.landscape;
  if (typeof input.printBackground === 'boolean') options.printBackground = input.printBackground;
  if (typeof input.preferCssPageSize === 'boolean') options.preferCssPageSize = input.preferCssPageSize;
  if (typeof input.pageSize === 'string' && (PDF_PAGE_SIZES as readonly string[]).includes(input.pageSize)) {
    options.pageSize = input.pageSize as PdfPageSize;
  }
  return options;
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

  const renderPdf = options.renderPdf;
  ipc.handle(DESKTOP_CHANNELS.renderPdf, async (_event: unknown, html: unknown, rawOptions: unknown): Promise<Uint8Array | null> => {
    if (!renderPdf) return null;
    if (typeof html !== 'string' || html.length === 0) throw new TypeError('renderPdf 需要非空 HTML 字符串');
    const pdf = await renderPdf(html, sanitizePdfOptions(rawOptions));
    if (!(pdf instanceof Uint8Array) || pdf.length === 0) throw new Error('renderPdf 返回空内容');
    return pdf;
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
