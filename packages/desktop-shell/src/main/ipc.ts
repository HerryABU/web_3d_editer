import type { BrowserWindow, IpcMain } from 'electron';
import {
  DESKTOP_CHANNELS,
  type DesktopCompileResult,
  type DesktopGgbImport,
  type DesktopNativeBundleResult,
  type DesktopNativeCompileResult,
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
  /** 把成品 HTML 输出为 PDF；未注入时 IPC 返回 null（无 Electron 单测环境） */
  renderPdf?: (html: string, options: HtmlPdfOptions) => Promise<Uint8Array>;
  /** 读取 vendor 白名单资源字节（导出 3D HTML 用）；未注入时 IPC 返回 null */
  readVendorAsset?: (file: string) => Promise<Uint8Array>;
  /** 离屏渲染页面并重采样为缩略图；未注入时 IPC 返回 null */
  renderThumbnail?: (html: string, options: ThumbnailOptions) => Promise<RenderedThumbnail>;
  /** 主进程直连拉取外源 HTML；未注入时返回 null */
  fetchUrlHtml?: (url: string) => Promise<{ html: string; finalUrl: string; status: number; bytes: number }>;
  /** Rust + C++ + Node/V8 三层 AST 内核 */
  astKernel?: { parse: (source: string, fragment?: boolean) => unknown; edit: (source: string, edit: unknown, fragment?: boolean) => unknown };
  /** Rust 词法 + C++ 代码生成 + Node/V8 语法校验的代码智能内核 */
  codeIntel?: {
    tokenize: (source: string, languageOrPath?: string, maxTokens?: number) => unknown;
    generateHtml: (input: Record<string, unknown>) => unknown;
    reemit: (source: string, languageOrPath?: string, mode?: number) => unknown;
  };
  /** 只读目录导入内核（支持 .git / node_modules / 点开头条目） */
  readSourceDirectory?: (dirPath: string, options?: Record<string, unknown>) => unknown;
  /** 原生目录选择对话框 + 读取；未注入时返回 null */
  pickSourceDirectory?: (options?: Record<string, unknown>) => Promise<unknown>;
  /** GitHub Releases 自动更新 */
  updater?: {
    check: () => Promise<unknown>;
    download: () => Promise<unknown>;
    install: (filePath: string) => void;
  };
  /** 原生扩展层状态（Rust / C++）；未注入时返回空数组 */
  nativeInfo?: () => DesktopNativeLayer[];
  /** 原生加速 .ggb 导入；未注入时返回 null（渲染进程回退纯 TS） */
  importGgb?: (bytes: Uint8Array) => Promise<DesktopGgbImport>;
  /** 内嵌 Node.js + Vite 编译 AI 生成项目；未注入时返回 null */
  compileProject?: (files: Array<{ path: string; content: string }>, framework: 'react' | 'vue') => Promise<DesktopCompileResult>;
  /** 原生编译内核：Rust + C++ + Node.js 原生 esbuild */
  compileSource?: (source: string) => Promise<DesktopNativeCompileResult>;
  bundleVirtual?: (files: Array<{ path: string; content: string }>, entry: string) => Promise<DesktopNativeBundleResult>;
  /** 打开独立 3D 场景编辑窗口（注入于桌面主进程） */
  openSceneEditor?: (scene: unknown, title?: string) => boolean;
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

  const compileSource = options.compileSource;
  ipc.handle(DESKTOP_CHANNELS.compileSource, async (_event: unknown, source: unknown): Promise<DesktopNativeCompileResult | null> => {
    if (!compileSource) return null;
    if (typeof source !== 'string') throw new TypeError('compileSource 需要源码字符串');
    return compileSource(source);
  });

  const bundleVirtual = options.bundleVirtual;
  ipc.handle(DESKTOP_CHANNELS.bundleVirtual, async (_event: unknown, files: unknown, entry: unknown): Promise<DesktopNativeBundleResult | null> => {
    if (!bundleVirtual) return null;
    if (!Array.isArray(files) || typeof entry !== 'string') throw new TypeError('bundleVirtual 需要文件数组与入口路径');
    return bundleVirtual(files as Array<{ path: string; content: string }>, entry);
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

  ipc.handle(DESKTOP_CHANNELS.fetchUrlHtml, async (_event: unknown, url: unknown) => {
    if (!options.fetchUrlHtml) return null;
    if (typeof url !== 'string' || !url) throw new TypeError('fetchUrlHtml 需要 URL 字符串');
    return options.fetchUrlHtml(url);
  });

  const astKernel = options.astKernel;
  ipc.handle(DESKTOP_CHANNELS.parseHtmlAst, async (_event: unknown, source: unknown, fragment: unknown) => {
    if (!astKernel) return null;
    if (typeof source !== 'string') throw new TypeError('parseHtmlAst 需要 HTML 字符串');
    return astKernel.parse(source, fragment === true);
  });

  ipc.handle(DESKTOP_CHANNELS.editHtmlAst, async (_event: unknown, source: unknown, editOp: unknown, fragment: unknown) => {
    if (!astKernel) return null;
    if (typeof source !== 'string' || !editOp || typeof editOp !== 'object') throw new TypeError('editHtmlAst 需要源码与编辑描述');
    return astKernel.edit(source, editOp, fragment === true);
  });

  const codeIntel = options.codeIntel;
  ipc.handle(DESKTOP_CHANNELS.codeTokenize, async (_event: unknown, source: unknown, languageOrPath: unknown, maxTokens: unknown) => {
    if (!codeIntel) return null;
    if (typeof source !== 'string') throw new TypeError('codeTokenize 需要源码字符串');
    const lang = typeof languageOrPath === 'string' ? languageOrPath : 'auto';
    const limit = typeof maxTokens === 'number' && Number.isFinite(maxTokens) && maxTokens > 0 ? Math.min(Math.floor(maxTokens), 2_000_000) : undefined;
    return codeIntel.tokenize(source, lang, limit);
  });
  ipc.handle(DESKTOP_CHANNELS.codeAstGenerate, async (_event: unknown, raw: unknown) => {
    if (!codeIntel) return null;
    if (!raw || typeof raw !== 'object') throw new TypeError('codeAstGenerate 需要参数对象');
    const input = raw as Record<string, unknown>;
    if (typeof input.source !== 'string' && (!input.root || typeof input.root !== 'object')) {
      throw new TypeError('codeAstGenerate 需要 source 或 AST root');
    }
    return codeIntel.generateHtml(input);
  });
  ipc.handle(DESKTOP_CHANNELS.codeTokenReemit, async (_event: unknown, source: unknown, languageOrPath: unknown, mode: unknown) => {
    if (!codeIntel) return null;
    if (typeof source !== 'string') throw new TypeError('codeTokenReemit 需要源码字符串');
    const lang = typeof languageOrPath === 'string' ? languageOrPath : 'auto';
    const m = mode === 1 || mode === 2 ? mode : 0;
    return codeIntel.reemit(source, lang, m);
  });

  const sanitizeDirOptions = (raw: unknown): Record<string, unknown> => {
    if (!raw || typeof raw !== 'object') return {};
    const input = raw as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of ['includeGit', 'includeNodeModules', 'includeDotFiles', 'followSymlinks']) {
      if (typeof input[k] === 'boolean') out[k] = input[k];
    }
    for (const k of ['maxFileBytes', 'maxTotalBytes', 'maxFiles']) {
      const v = input[k];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v;
    }
    return out;
  };

  ipc.handle(DESKTOP_CHANNELS.readSourceDirectory, async (_event: unknown, dirPath: unknown, opts: unknown) => {
    if (!options.readSourceDirectory) return null;
    if (typeof dirPath !== 'string' || !dirPath.trim() || dirPath.length > 4096) {
      throw new TypeError('readSourceDirectory 需要合法的文件夹路径字符串');
    }
    return options.readSourceDirectory(dirPath, sanitizeDirOptions(opts));
  });

  ipc.handle(DESKTOP_CHANNELS.pickSourceDirectory, async (_event: unknown, opts: unknown) => {
    if (!options.pickSourceDirectory) return null;
    return options.pickSourceDirectory(sanitizeDirOptions(opts));
  });

  const updater = options.updater;
  ipc.handle(DESKTOP_CHANNELS.checkGithubRelease, async () => {
    if (!updater) return null;
    return updater.check();
  });
  ipc.handle(DESKTOP_CHANNELS.downloadGithubRelease, async () => {
    if (!updater) return null;
    return updater.download();
  });
  ipc.handle(DESKTOP_CHANNELS.installGithubRelease, async (_event: unknown, filePath: unknown) => {
    if (!updater) return false;
    if (typeof filePath !== 'string' || !filePath) throw new TypeError('installGithubRelease 需要安装包路径');
    updater.install(filePath);
    return true;
  });

  ipc.handle(DESKTOP_CHANNELS.openSceneEditor, async (_event: unknown, scene: unknown, title?: unknown) => {
    if (!options.openSceneEditor) return false;
    return options.openSceneEditor(scene, typeof title === 'string' ? title : undefined);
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
