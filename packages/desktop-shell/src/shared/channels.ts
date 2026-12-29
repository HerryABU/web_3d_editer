/** 主进程与预加载脚本共享的 IPC 频道名与桥接类型。 */
export const DESKTOP_CHANNELS = {
  info: 'web3d:desktop:info',
  minimize: 'web3d:desktop:minimize',
  toggleMaximize: 'web3d:desktop:toggle-maximize',
  close: 'web3d:desktop:close',
  openExternal: 'web3d:desktop:open-external',
  vendorAsset: 'web3d:desktop:vendor-asset',
  renderPdf: 'web3d:desktop:render-pdf',
  renderThumbnail: 'web3d:desktop:render-thumbnail',
  nativeInfo: 'web3d:desktop:native-info',
  importGgb: 'web3d:desktop:import-ggb',
  compileProject: 'web3d:desktop:compile-project',
  compileSource: 'web3d:desktop:compile-source',
  bundleVirtual: 'web3d:desktop:bundle-virtual',
  fetchUrlHtml: 'web3d:desktop:fetch-url-html',
  parseHtmlAst: 'web3d:desktop:parse-html-ast',
  editHtmlAst: 'web3d:desktop:edit-html-ast',
  codeTokenize: 'web3d:desktop:code-tokenize',
  codeAstGenerate: 'web3d:desktop:code-ast-generate',
  codeTokenReemit: 'web3d:desktop:code-token-reemit',
  readSourceDirectory: 'web3d:desktop:read-source-directory',
  pickSourceDirectory: 'web3d:desktop:pick-source-directory',
  checkGithubRelease: 'web3d:desktop:check-github-release',
  downloadGithubRelease: 'web3d:desktop:download-github-release',
  installGithubRelease: 'web3d:desktop:install-github-release',
  openSceneEditor: 'web3d:desktop:open-scene-editor',
  sceneEditorDirty: 'web3d:desktop:scene-editor-dirty',
  sceneEditorCommit: 'web3d:desktop:scene-editor-commit',
  sceneEditorInit: 'web3d:scene-editor:init',
  sceneEditorSaveRequest: 'web3d:scene-editor:save-request',
  sceneEditorCommitEvent: 'web3d:scene-editor:commit',
} as const;

export type DesktopChannel = (typeof DESKTOP_CHANNELS)[keyof typeof DESKTOP_CHANNELS];

export interface DesktopVersions {
  app: string;
  electron: string;
  chrome: string;
  node: string;
}

export interface DesktopInfo {
  platform: string;
  versions: DesktopVersions;
}

/** 桌面壳 PDF 渲染选项（仅白名单字段，主进程会再次校验）。 */
export interface DesktopPdfOptions {
  landscape?: boolean;
  printBackground?: boolean;
  preferCssPageSize?: boolean;
  pageSize?: 'A3' | 'A4' | 'A5' | 'Legal' | 'Letter' | 'Tabloid';
}

/** 页面缩略图渲染选项（全部可省略，主进程按默认值并做范围收敛）。 */
export interface DesktopThumbnailOptions {
  viewportWidth?: number;
  viewportHeight?: number;
  targetWidth?: number;
  targetHeight?: number;
}

/** 渲染后的缩略图：BGRA 像素（Electron NativeImage.toBitmap 通道顺序），长度 = width * height * 4。 */
export interface DesktopThumbnail {
  width: number;
  height: number;
  bgra: Uint8Array;
}

/** 原生扩展层（Rust / C++ Node-API addon）的加载状态。 */
export interface DesktopNativeLayer {
  name: 'rust-core' | 'cpp-render';
  language: 'rust' | 'cpp';
  binary: string;
  path: string;
  loaded: boolean;
  version: string | null;
  error: string | null;
}

/** 渲染进程里 `window.web3dDesktop` 的形状（由 preload 通过 contextBridge 注入）。 */
export interface DesktopBridge {
  isDesktop: true;
  /** 桌面内嵌的非 WASM 内核 HTTP 服务器地址（供服务器处理模式或用户处理 WASM 拉取 .wasm 使用） */
  kernelServerUrl?: string;
  info: () => Promise<DesktopInfo>;
  minimize: () => void;
  toggleMaximize: () => void;
  close: () => void;
  openExternal: (url: string) => Promise<boolean>;
  /** 把成品 HTML 交给隐藏窗口经 Chromium/Skia 输出矢量 PDF；主进程未注入渲染服务时返回 null */
  renderPdf: (html: string, options?: DesktopPdfOptions) => Promise<Uint8Array | null>;
  /** 读取 vendor 白名单资源（three.mjs / babylon.mjs / rapier.mjs / havok.mjs / havok.wasm）字节 */
  readVendorAsset: (file: string) => Promise<Uint8Array | null>;
  /** 离屏渲染页面截图并缩略为 BGRA 位图（主进程未注入渲染服务时返回 null） */
  renderThumbnail: (html: string, options?: DesktopThumbnailOptions) => Promise<DesktopThumbnail | null>;
  /** 原生扩展（Rust / C++）加载状态；浏览器版没有该能力 */
  nativeInfo: () => Promise<DesktopNativeLayer[]>;
  /** 原生加速的 .ggb 加载：Rust 索引 + C++/Node 解压 + vm 语法诊断 */
  importGgb?: (bytes: Uint8Array) => Promise<DesktopGgbImport | null>;
  /** 内嵌 Node.js + Vite 编译 AI 生成的 React / Vue 项目 */
  compileProject?: (
    files: Array<{ path: string; content: string }>, framework: 'react' | 'vue',
  ) => Promise<DesktopCompileResult | null>;
  /** Rust + C++ 辅助 + Node.js 原生 esbuild 转译（零 wasm） */
  compileSource?: (source: string) => Promise<DesktopNativeCompileResult | null>;
  bundleVirtual?: (
    files: Array<{ path: string; content: string }>, entry: string,
  ) => Promise<DesktopNativeBundleResult | null>;
  /** 主进程直连拉取任意外源 HTML（绕过 CORS），供 AST 内核解析 */
  fetchUrlHtml?: (url: string) => Promise<{ html: string; finalUrl: string; status: number; bytes: number } | null>;
  /** Rust + C++ + Node/V8 三层 AST 内核解析 */
  parseHtmlAst?: (source: string, fragment?: boolean) => Promise<unknown>;
  /** 三层 AST 内核编辑：C++ 应用精确源码补丁 */
  editHtmlAst?: (source: string, edit: unknown, fragment?: boolean) => Promise<unknown>;
  /** Rust 词法 + C++ 交叉扫描 + Node/V8 AST 的代码智能（Token/折叠/括号/大纲/诊断） */
  codeTokenize?: (source: string, languageOrPath?: string, maxTokens?: number) => Promise<unknown>;
  /** C++ HTML AST 代码生成 + Node/V8 parse5 往返校验 + Rust 生成码词法高亮 */
  codeAstGenerate?: (input: unknown) => Promise<unknown>;
  /** Rust 词法 → C++ Token 流重排压缩代码 */
  codeTokenReemit?: (source: string, languageOrPath?: string, mode?: number) => Promise<unknown>;
  /** 只读扫描指定文件夹并返回文本文件（支持 .git / node_modules / 点目录开关），未在桌面环境时返回 null */
  readSourceDirectory?: (dirPath: string, options?: Record<string, unknown>) => Promise<unknown>;
  /** 弹出系统原生文件夹选择框并读取所选目录；用户取消时返回 null */
  pickSourceDirectory?: (options?: Record<string, unknown>) => Promise<unknown>;
  /** 检查 GitHub Releases 最新版本与当前平台安装包 */
  checkGithubRelease?: () => Promise<{
    version: string; tag: string; name: string; notes: string; url: string; publishedAt: string;
    prerelease: boolean; currentVersion: string; updateAvailable: boolean;
    asset: { name: string; url: string; size: number } | null;
  }>;
  /** 下载最新 Release 安装包 */
  downloadGithubRelease?: () => Promise<{ filePath: string; size: number; sha256: string } | null>;
  /** 安装已下载的安装包并退出旧版 */
  installGithubRelease?: (filePath: string) => Promise<boolean>;
  /** 打开独立 3D 场景编辑窗口（复用主窗口的场景文档，关闭时提示是否保存） */
  openSceneEditor?: (scene: unknown, title?: string) => Promise<boolean>;
  /** 标记独立 3D 窗口存在未保存修改 */
  setSceneEditorDirty?: (dirty: boolean) => void;
  /** 把独立 3D 窗口当前场景提交回主窗口 */
  commitSceneEditor?: (scene: unknown) => void;
  /** 订阅独立 3D 窗口初始化场景 */
  onSceneEditorInit?: (handler: (scene: unknown, title?: string) => void) => () => void;
  /** 订阅保存请求（用户点击「保存」关闭窗口时触发） */
  onSceneEditorSaveRequest?: (handler: () => void) => () => void;
  /** 主窗口订阅独立 3D 窗口提交的场景 */
  onSceneEditorCommit?: (handler: (scene: unknown) => void) => () => void;
}

export interface DesktopNativeCompileResult {
  js: string;
  lineCount: number;
  imports: string[];
  exports: string[];
  symbols: string[];
  diagnostics: string[];
  nativeLayers: string[];
}

export interface DesktopNativeBundleResult {
  js: string;
  size: number;
  inputs: string[];
  diagnostics: string[];
  nativeLayers: string[];
}

export interface DesktopCompileResult {
  ok: boolean;
  files: Array<{ path: string; content: string; base64?: boolean }>;
  logs: string[];
  durationMs: number;
  /** 内置独立 Node.js + Vite 运行时信息（用于界面确认当前编译环境） */
  nodeRuntime?: {
    binary: string;
    execPath: string;
    version: string;
    standalone: boolean;
    viteVersion?: string;
    pid?: number;
  };
}

export interface DesktopGgbImport {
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
