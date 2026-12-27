import { join, resolve } from 'node:path';

export interface DesktopPathOptions {
  /** 打包后的 main.cjs 所在目录（packages/desktop-shell/dist） */
  moduleDir: string;
  env?: Record<string, string | undefined>;
  isPackaged?: boolean;
  resourcesPath?: string;
}

export interface DesktopPaths {
  /** 编辑器前端构建产物目录（含 index.html） */
  editorDistDir: string;
  /** 可选的 Vite 开发服务器地址（仅本机回环） */
  devServerUrl: string | null;
  /** 预加载脚本路径 */
  preloadPath: string;
  /** 原生扩展（Rust / C++ Node-API addon）根目录，内含 <platform>-<arch>/<layer>.node */
  nativeRoot: string;
  /** WASM 内核二进制目录（用户处理模式使用，内含 rust-core.wasm 与 cpp-render.wasm） */
  wasmDir: string;
}

function cleanEnv(value: string | undefined): string | null {
  const trimmed = (value || '').trim();
  return trimmed ? trimmed : null;
}

/**
 * 解析桌面壳的运行路径：
 * 1. 环境变量 WEB3D_DEV_SERVER_URL 指定开发服务器（Vite dev）；
 * 2. 环境变量 WEB3D_EDITOR_DIST 指定编辑器构建目录；
 * 3. 打包后从 resources/editor 加载；
 * 4. 开发仓库内默认从同级 packages/editor-shell/dist 加载。
 */
export function resolveDesktopPaths(options: DesktopPathOptions): DesktopPaths {
  const env = options.env || {};
  const editorDistDir = cleanEnv(env.WEB3D_EDITOR_DIST)
    ? resolve(cleanEnv(env.WEB3D_EDITOR_DIST) as string)
    : options.isPackaged && options.resourcesPath
      ? join(options.resourcesPath, 'editor')
      : resolve(options.moduleDir, '..', '..', 'editor-shell', 'dist');
  const nativeRoot = cleanEnv(env.WEB3D_NATIVE_ROOT)
    ? resolve(cleanEnv(env.WEB3D_NATIVE_ROOT) as string)
    : options.isPackaged && options.resourcesPath
      ? join(options.resourcesPath, 'native')
      : resolve(options.moduleDir, '..', '..', 'native-bridge', 'native');
  const wasmDir = cleanEnv(env.WEB3D_WASM_DIR)
    ? resolve(cleanEnv(env.WEB3D_WASM_DIR) as string)
    : join(nativeRoot, 'wasm');
  return {
    editorDistDir,
    devServerUrl: cleanEnv(env.WEB3D_DEV_SERVER_URL),
    preloadPath: join(options.moduleDir, 'preload.cjs'),
    nativeRoot,
    wasmDir,
  };
}
