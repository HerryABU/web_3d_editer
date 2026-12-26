import {
  applyTheme, normalizeTheme, persistTheme, readStoredTheme, THEME_STORAGE_KEY,
  type ThemeMode, type ThemeRootLike, type ThemeStorageLike,
} from './theme-mode.ts';

function browserStorage(): ThemeStorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function prefersLightScheme(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-color-scheme: light)').matches;
  } catch {
    return false;
  }
}

/** 首屏（React 挂载前）读取的初始主题：本地偏好 > 系统偏好 > 深色。 */
export function initialTheme(): ThemeMode {
  return normalizeTheme(readStoredTheme(browserStorage()), prefersLightScheme());
}

export function saveTheme(theme: ThemeMode): void {
  persistTheme(browserStorage(), theme);
}

export function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  applyTheme(document.documentElement as unknown as ThemeRootLike, theme);
}

export { THEME_STORAGE_KEY };
