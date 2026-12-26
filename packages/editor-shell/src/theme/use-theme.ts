import { useCallback, useEffect, useState } from 'react';
import { nextTheme, type ThemeMode } from './theme-mode.ts';
import { applyThemeToDocument, initialTheme, saveTheme } from './theme-store.ts';

export interface ThemeController {
  theme: ThemeMode;
  toggleTheme: () => void;
}

/** 编辑器主题控制器：切换后立即写入 html[data-theme] 并持久化到 localStorage。 */
export function useTheme(): ThemeController {
  const [theme, setTheme] = useState<ThemeMode>(() => initialTheme());
  useEffect(() => {
    applyThemeToDocument(theme);
    saveTheme(theme);
  }, [theme]);
  const toggleTheme = useCallback(() => setTheme((current) => nextTheme(current)), []);
  return { theme, toggleTheme };
}
