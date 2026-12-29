/** 渲染进程一侧对 Electron 桌面壳桥接（window.web3dDesktop）的最小类型与安全解析。 */

export interface DesktopInfoLike {
  platform: string;
  versions: {
    app: string;
    electron: string;
    chrome: string;
    node: string;
  };
}

export interface DesktopPdfOptionsLike {
  landscape?: boolean;
  printBackground?: boolean;
  preferCssPageSize?: boolean;
  pageSize?: 'A3' | 'A4' | 'A5' | 'Legal' | 'Letter' | 'Tabloid';
}

export interface DesktopThumbnailOptionsLike {
  viewportWidth?: number;
  viewportHeight?: number;
  targetWidth?: number;
  targetHeight?: number;
}

export interface DesktopThumbnailLike {
  width: number;
  height: number;
  /** BGRA 像素（Electron NativeImage.toBitmap 通道顺序） */
  bgra: Uint8Array | ArrayLike<number>;
}

export interface DesktopNativeLayerLike {
  name: string;
  language: string;
  binary: string;
  path?: string;
  loaded: boolean;
  version: string | null;
  error: string | null;
}

export interface DesktopGgbImportLike {
  project: unknown;
  warnings: string[];
  diagnostics: {
    nativeLayers: string[];
    decompressor: 'cpp-render' | 'node-zlib' | 'ts-fallback';
    entries: number;
    scriptHits: number;
    syntaxErrors: string[];
    elapsedMs: number;
  };
}

export interface DesktopCompileResultLike {
  ok: boolean;
  files: Array<{ path: string; content: string; base64?: boolean }>;
  logs: string[];
  durationMs: number;
  nodeRuntime?: {
    binary: string;
    execPath: string;
    version: string;
    standalone: boolean;
    viteVersion?: string;
    pid?: number;
  };
}

export interface DesktopBridgeLike {
  isDesktop: true;
  /** 桌面内嵌的非 WASM 内核 HTTP 服务器地址 */
  kernelServerUrl?: string;
  info: () => Promise<DesktopInfoLike>;
  openExternal?: (url: string) => Promise<boolean>;
  /** 把成品 HTML 交给桌面壳主进程经 Chromium/Skia 输出矢量 PDF；浏览器版没有该能力 */
  renderPdf?: (html: string, options?: DesktopPdfOptionsLike) => Promise<Uint8Array | null>;
  /** 页面列表缩略图：桌面壳离屏截图 + 原生重采样返回 BGRA 位图；浏览器版没有该能力 */
  renderThumbnail?: (html: string, options?: DesktopThumbnailOptionsLike) => Promise<DesktopThumbnailLike | null>;
  /** 原生扩展（Rust / C++）加载状态 */
  nativeInfo?: () => Promise<DesktopNativeLayerLike[]>;
  /** 读取编辑器 vendor 目录白名单资源（导出 3D HTML 用） */
  readVendorAsset?: (file: string) => Promise<Uint8Array | null>;
  /** Rust + C++ 辅助 + Node.js 原生 esbuild 编译（无 wasm） */
  compileSource?: (source: string) => Promise<{ js: string; lineCount: number; diagnostics?: string[] } | null>;
  bundleVirtual?: (files: Array<{ path: string; content: string }>, entry: string) => Promise<{ js: string; size: number; inputs: string[] } | null>;
  /** 原生加速 .ggb 加载 */
  importGgb?: (bytes: Uint8Array) => Promise<DesktopGgbImportLike | null>;
  /** 内嵌 Node.js + Vite 编译 AI 生成的 React / Vue 项目 */
  compileProject?: (
    files: Array<{ path: string; content: string }>, framework: 'react' | 'vue',
  ) => Promise<DesktopCompileResultLike | null>;
  /** 主进程直连拉取外源 HTML（无 CORS） */
  fetchUrlHtml?: (url: string) => Promise<{ html: string; finalUrl: string; status: number; bytes: number } | null>;
  /** Rust + C++ + Node/V8 三层 AST 内核 */
  parseHtmlAst?: (source: string, fragment?: boolean) => Promise<unknown>;
  editHtmlAst?: (source: string, edit: unknown, fragment?: boolean) => Promise<unknown>;
  /** 代码智能内核：Rust 词法 + C++ 生成 + Node/V8 校验 */
  codeTokenize?: (source: string, languageOrPath?: string, maxTokens?: number) => Promise<unknown>;
  codeAstGenerate?: (input: unknown) => Promise<unknown>;
  codeTokenReemit?: (source: string, languageOrPath?: string, mode?: number) => Promise<unknown>;
  readSourceDirectory?: (dirPath: string, options?: Record<string, unknown>) => Promise<unknown>;
  pickSourceDirectory?: (options?: Record<string, unknown>) => Promise<unknown>;
  /** GitHub Releases 自动更新 */
  checkGithubRelease?: () => Promise<GithubReleaseInfoLike | null>;
  downloadGithubRelease?: () => Promise<{ filePath: string; size: number; sha256: string } | null>;
  installGithubRelease?: (filePath: string) => Promise<boolean>;
  /** 打开独立 3D 场景编辑窗口 */
  openSceneEditor?: (scene: unknown, title?: string) => Promise<boolean>;
  setSceneEditorDirty?: (dirty: boolean) => void;
  commitSceneEditor?: (scene: unknown) => void;
  onSceneEditorInit?: (handler: (scene: unknown, title?: string) => void) => () => void;
  onSceneEditorSaveRequest?: (handler: () => void) => () => void;
  onSceneEditorCommit?: (handler: (scene: unknown) => void) => () => void;
}

export interface GithubReleaseInfoLike {
  version: string;
  tag: string;
  name: string;
  notes: string;
  url: string;
  publishedAt: string;
  prerelease: boolean;
  currentVersion: string;
  updateAvailable: boolean;
  asset: { name: string; url: string; size: number } | null;
}

/** 只接受由桌面壳 preload 注入且带 info() 的对象，避免页面里被任意对象冒充。 */
export function resolveDesktopBridge(candidate: unknown): DesktopBridgeLike | null {
  if (!candidate || typeof candidate !== 'object') return null;
  const bridge = candidate as Partial<DesktopBridgeLike>;
  if (bridge.isDesktop !== true || typeof bridge.info !== 'function') return null;
  return bridge as DesktopBridgeLike;
}

/** 浏览器里返回 null；在 Electron 桌面壳里返回桥接对象。 */
export function currentDesktopBridge(): DesktopBridgeLike | null {
  if (typeof window === 'undefined') return null;
  return resolveDesktopBridge((window as unknown as { web3dDesktop?: unknown }).web3dDesktop);
}
