import type { BrowserWindow } from 'electron';

/** 在渲染进程里执行的探测脚本：确认编辑器界面已渲染且 preload 桥已注入。 */
export const PROBE_SCRIPT = `JSON.stringify({
  title: document.title,
  buttons: document.querySelectorAll('button').length,
  templateGallery: !!document.querySelector('.template-trigger'),
  motionBar: !!document.querySelector('.motion-command-bar'),
  themeToggle: !!document.querySelector('[data-theme-toggle]'),
  theme: document.documentElement.dataset.theme || null,
  desktopBridge: !!(window.web3dDesktop && window.web3dDesktop.isDesktop),
})`;

export interface ProbeResult {
  title: string;
  buttons: number;
  templateGallery: boolean;
  motionBar: boolean;
  themeToggle: boolean;
  theme: string | null;
  desktopBridge: boolean;
}

/**
 * 冒烟探测：主进程加载完页面后读取渲染进程的关键 DOM 与桥接状态，
 * 用于无人工介入地验证 Electron 桌面壳确实把编辑器跑起来了。
 */
export function attachDesktopProbe(
  window: BrowserWindow,
  onResult: (result: ProbeResult) => void,
  onError?: (error: unknown) => void,
): void {
  window.webContents.once('did-finish-load', () => {
    void window.webContents.executeJavaScript(PROBE_SCRIPT)
      .then((raw: unknown) => {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) as ProbeResult : raw as ProbeResult;
        onResult(parsed);
      })
      .catch((error: unknown) => {
        if (onError) onError(error);
      });
  });
}
