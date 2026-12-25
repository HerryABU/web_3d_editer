import type { BrowserWindowConstructorOptions } from 'electron';

export interface MainWindowSpec {
  preloadPath: string;
  title?: string;
  width?: number;
  height?: number;
  backgroundColor?: string;
  icon?: string;
}

/** 主窗口安全配置：上下文隔离、禁用 Node 集成、启用沙箱，只通过 preload 桥暴露最小 API。 */
export function buildMainWindowOptions(spec: MainWindowSpec): BrowserWindowConstructorOptions {
  const options: BrowserWindowConstructorOptions = {
    width: spec.width ?? 1440,
    height: spec.height ?? 900,
    minWidth: 1100,
    minHeight: 700,
    title: spec.title ?? 'Web3D Studio',
    backgroundColor: spec.backgroundColor ?? '#171b24',
    show: false,
    webPreferences: {
      preload: spec.preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webSecurity: true,
    },
  };
  if (spec.icon) options.icon = spec.icon;
  return options;
}
