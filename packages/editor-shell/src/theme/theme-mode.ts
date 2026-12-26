/** 主题偏好：浅色（白）与深色（黑）两档；纯函数便于无 DOM 单元测试。 */
export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'web3d:theme';

/** 支持写入主题的最小根节点（浏览器里是 document.documentElement）。 */
export interface ThemeRootLike {
  dataset: { theme?: string };
  style: { colorScheme?: string };
}

/** localStorage 最小接口，便于测试与在受限环境下降级。 */
export interface ThemeStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

/** 已保存且合法时优先；否则跟随系统浅色偏好，默认深色。 */
export function normalizeTheme(stored: string | null | undefined, prefersLight: boolean): ThemeMode {
  if (isThemeMode(stored)) return stored;
  return prefersLight ? 'light' : 'dark';
}

export function nextTheme(theme: ThemeMode): ThemeMode {
  return theme === 'dark' ? 'light' : 'dark';
}

/** 把主题写到根节点：data-theme 驱动 tokens.css 覆盖，color-scheme 让原生控件/滚动条跟随。 */
export function applyTheme(root: ThemeRootLike, theme: ThemeMode): void {
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}

export function readStoredTheme(storage: ThemeStorageLike | null | undefined): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(THEME_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function persistTheme(storage: ThemeStorageLike | null | undefined, theme: ThemeMode): void {
  if (!storage) return;
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // 某些受限来源下 localStorage 不可写，主题仍会在本次会话内生效。
  }
}
