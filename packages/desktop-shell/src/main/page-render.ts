/**
 * 页面介入渲染：把生成的 HTML 成品交给宿主离屏页面渲染，产出 PDF（Chromium/Skia 矢量）
 * 或位图缩略图（NativeImage 位图 → 原生重采样）。纯编排逻辑，通过 PageRenderHost 注入宿主能力，
 * Electron 实现见 electron-page-render-host.ts。
 */

export type PdfPageSize = 'A3' | 'A4' | 'A5' | 'Legal' | 'Letter' | 'Tabloid';

export interface HtmlPdfOptions {
  landscape?: boolean;
  /** 默认 true：幻灯片/页面设计有背景色与色块，关闭会丢失 */
  printBackground?: boolean;
  /** 默认 true：沿用发布页面 CSS 的 @page 尺寸 */
  preferCssPageSize?: boolean;
  pageSize?: PdfPageSize;
}

export interface OffscreenPageOptions {
  width: number;
  height: number;
  /** true 时启用离屏渲染（OSR），用于 capturePage 缩略图；PDF 不需要 */
  offscreen: boolean;
}

export interface PdfPrintRequest {
  printBackground: boolean;
  preferCssPageSize: boolean;
  landscape?: boolean;
  pageSize?: PdfPageSize;
}

export interface OffscreenPageWindow {
  loadHtmlFile(filePath: string): Promise<void>;
  printToPDF(options: PdfPrintRequest): Promise<Uint8Array>;
  captureBitmap(): Promise<{ width: number; height: number; bitmap: Uint8Array }>;
  close(): void;
}

export interface TempHtmlFile {
  filePath: string;
  cleanup: () => void | Promise<void>;
}

export interface PageRenderHost {
  createWindow(options: OffscreenPageOptions): OffscreenPageWindow;
  writeTempHtml(html: string): Promise<TempHtmlFile>;
}

export interface PagePixelResizer {
  downsampleRgba(width: number, height: number, pixels: Uint8Array, targetWidth: number, targetHeight: number): Uint8Array;
}

export interface ThumbnailOptions {
  /** 离屏视口尺寸（CSS 像素） */
  viewportWidth: number;
  viewportHeight: number;
  /** 目标缩略图尺寸 */
  targetWidth: number;
  targetHeight: number;
}

export interface RenderedThumbnail {
  width: number;
  height: number;
  /** 与宿主位图同通道布局的像素（Electron NativeImage.toBitmap 为 BGRA），长度 = width*height*4 */
  bitmap: Uint8Array;
  source: { width: number; height: number };
}

const PDF_PAGE_SIZES: readonly PdfPageSize[] = ['A3', 'A4', 'A5', 'Legal', 'Letter', 'Tabloid'];

function assertHtml(html: string): void {
  if (typeof html !== 'string' || html.length === 0) throw new TypeError('html 必须是非空字符串');
}

function assertPositiveInt(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 1) throw new RangeError(`${name} 必须是正整数`);
}

function assertPdfOptions(options: HtmlPdfOptions): void {
  if (options.pageSize !== undefined && !PDF_PAGE_SIZES.includes(options.pageSize)) {
    throw new RangeError(`不支持的 pageSize：${String(options.pageSize)}`);
  }
}

/** 渲染 HTML 为 PDF（矢量、文字可选），无论成功失败都关闭窗口并清理临时文件。 */
export async function renderHtmlToPdf(html: string, host: PageRenderHost, options: HtmlPdfOptions = {}): Promise<Uint8Array> {
  assertHtml(html);
  assertPdfOptions(options);
  const request: PdfPrintRequest = {
    printBackground: options.printBackground ?? true,
    preferCssPageSize: options.preferCssPageSize ?? true,
    ...(options.landscape !== undefined ? { landscape: options.landscape } : {}),
    ...(options.pageSize !== undefined ? { pageSize: options.pageSize } : {}),
  };
  const temp = await host.writeTempHtml(html);
  try {
    const pageWindow = host.createWindow({ width: 1280, height: 720, offscreen: false });
    try {
      await pageWindow.loadHtmlFile(temp.filePath);
      const pdf = await pageWindow.printToPDF(request);
      if (!(pdf instanceof Uint8Array) || pdf.length === 0) throw new Error('printToPDF 返回空内容');
      return pdf;
    } finally {
      pageWindow.close();
    }
  } finally {
    await temp.cleanup();
  }
}

/** 离屏渲染 HTML 截图为位图，再交给原生（C++）或 TS 重采样为目标尺寸缩略图。 */
export async function renderHtmlThumbnail(
  html: string,
  host: PageRenderHost,
  resizer: PagePixelResizer,
  options: ThumbnailOptions,
): Promise<RenderedThumbnail> {
  assertHtml(html);
  assertPositiveInt('viewportWidth', options.viewportWidth);
  assertPositiveInt('viewportHeight', options.viewportHeight);
  assertPositiveInt('targetWidth', options.targetWidth);
  assertPositiveInt('targetHeight', options.targetHeight);
  const temp = await host.writeTempHtml(html);
  try {
    const pageWindow = host.createWindow({
      width: options.viewportWidth,
      height: options.viewportHeight,
      offscreen: true,
    });
    try {
      await pageWindow.loadHtmlFile(temp.filePath);
      const shot = await pageWindow.captureBitmap();
      assertPositiveInt('bitmap.width', shot.width);
      assertPositiveInt('bitmap.height', shot.height);
      if (!(shot.bitmap instanceof Uint8Array) || shot.bitmap.length < shot.width * shot.height * 4) {
        throw new Error(`capturePage 位图长度不足：需要 ${shot.width * shot.height * 4}，实际 ${shot.bitmap.length}`);
      }
      const bitmap = resizer.downsampleRgba(
        shot.width,
        shot.height,
        shot.bitmap,
        options.targetWidth,
        options.targetHeight,
      );
      if (!(bitmap instanceof Uint8Array) || bitmap.length !== options.targetWidth * options.targetHeight * 4) {
        throw new Error('重采样结果长度与目标尺寸不符');
      }
      return {
        width: options.targetWidth,
        height: options.targetHeight,
        bitmap,
        source: { width: shot.width, height: shot.height },
      };
    } finally {
      pageWindow.close();
    }
  } finally {
    await temp.cleanup();
  }
}
