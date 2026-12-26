import type { BrowserWindow, IpcMain } from 'electron';
import {
  DESKTOP_CHANNELS,
  type DesktopCompileResult,
  type DesktopGgbImport,
  type DesktopInfo,
  type DesktopNativeLayer,
  type DesktopVersions,
} from '../shared/channels.ts';
import type {
  HtmlPdfOptions,
  PdfPageSize,
  RenderedThumbnail,
  ThumbnailOptions,
} from './page-render.ts';

export interface DesktopIpcOptions {
  getWindow: () => BrowserWindow | null;
  versions: DesktopVersions;
  openExternal: (url: string) => void;
  /** 读取 vendor wasm 字节；未注入时返回 null，渲染进程回退到 URL 加载 */
  readVendorWasm?: () => Promise<Uint8Array>;
  /** 把成品 HTML 输出为 PDF；未注入时 IPC 返回 null（无 Electron 单测环境） */
  renderPdf?: (html: string, options: HtmlPdfOptions) => Promise<Uint8Array>;
  /** 读取 vendor 白名单资源字节（导出 3D HTML 用）；未注入时 IPC 返回 null */
  readVendorAsset?: (file: string) => Promise<Uint8Array>;
  /** 离屏渲染页面并重采样为缩略图；未注入时 IPC 返回 null */
  renderThumbnail?: (html: string, options: ThumbnailOptions) => Promise<RenderedThumbnail>;
  /** 原生扩展层状态（Rust / C++）；未注入时返回空数组 */
  nativeInfo?: () => DesktopNativeLayer[];
  /** 原生加速 .ggb 导入；未注入时返回 null（渲染进程回退纯 TS） */
  importGgb?: (bytes: Uint8Array) => Promise<DesktopGgbImport>;
  /** 内嵌 Node.js + Vite 编译 AI 生成项目；未注入时返回 null */
  compileProject?: (files: Array<{ path: string; content: string }>, framework: 'react' | 'vue') => Promise<DesktopCompileResult>;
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

const THUMBNAIL_DEFAULTS = {
  viewportWidth: 800,
  viewportHeight: 500,
  targetWidth: 160,
  targetHeight: 100,
} as const;

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

/** 缩略图参数白名单 + 范围收敛，避免渲染进程传入超大离屏视口。 */
function sanitizeThumbnailOptions(raw: unknown): ThumbnailOptions {
  const input = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return {
    viewportWidth: clampInt(input.viewportWidth, THUMBNAIL_DEFAULTS.viewportWidth, 320, 1920),
    viewportHeight: clampInt(input.viewportHeight, THUMBNAIL_DEFAULTS.viewportHeight, 200, 1200),
    targetWidth: clampInt(input.targetWidth, THUMBNAIL_DEFAULTS.targetWidth, 40, 480),
    targetHeight: clampInt(input.targetHeight, THUMBNAIL_DEFAULTS.targetHeight, 24, 300),
  };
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

  ipc.handle(DESKTOP_CHANNELS.vendorAsset, async (_event: unknown, file: unknown): Promise<Uint8Array | null> => {
    if (!options.readVendorAsset || typeof file !== 'string' || file.length === 0) return null;
    return options.readVendorAsset(file);
  });

  const renderThumbnail = options.renderThumbnail;
  ipc.handle(DESKTOP_CHANNELS.renderThumbnail, async (_event: unknown, html: unknown, rawOptions: unknown) => {
    if (!renderThumbnail) return null;
    if (typeof html !== 'string' || html.length === 0) throw new TypeError('renderThumbnail 需要非空 HTML 字符串');
    const shot = await renderThumbnail(html, sanitizeThumbnailOptions(rawOptions));
    if (!(shot.bitmap instanceof Uint8Array) || shot.bitmap.length !== shot.width * shot.height * 4) {
      throw new Error('renderThumbnail 返回无效位图');
    }
    return { width: shot.width, height: shot.height, bgra: shot.bitmap };
  });

  const compileProject = options.compileProject;
  ipc.handle(DESKTOP_CHANNELS.compileProject, async (_event: unknown, files: unknown, framework: unknown): Promise<DesktopCompileResult | null> => {
    if (!compileProject) return null;
    if (!Array.isArray(files) || (framework !== 'react' && framework !== 'vue')) throw new TypeError('compileProject 需要文件数组与 react/vue 框架');
    return compileProject(files as Array<{ path: string; content: string }>, framework);
  });

  ipc.handle(DESKTOP_CHANNELS.nativeInfo, (): DesktopNativeLayer[] => options.nativeInfo?.() ?? []);

  const importGgb = options.importGgb;
  ipc.handle(DESKTOP_CHANNELS.importGgb, async (_event: unknown, bytes: unknown): Promise<DesktopGgbImport | null> => {
    if (!importGgb) return null;
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) throw new TypeError('importGgb 需要非空字节数组');
    return importGgb(bytes);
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
