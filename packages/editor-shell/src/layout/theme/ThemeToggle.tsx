import type { ThemeMode } from '../../theme/theme-mode.ts';

export interface ThemeToggleProps {
  theme: ThemeMode;
  onToggle: () => void;
}

/** 顶栏主题切换按钮：显示当前主题（深色/浅色），点击切换到另一套。 */
export function ThemeToggle(props: ThemeToggleProps) {
  const target = props.theme === 'dark' ? '浅色' : '深色';
  const current = props.theme === 'dark' ? '深色' : '浅色';
  return (
    <button
      type="button"
      className="theme-toggle"
      data-theme-toggle=""
      data-theme-current={props.theme}
      title={`当前为${current}主题，点击切换为${target}主题`}
      aria-label={`当前为${current}主题，切换为${target}主题`}
      onClick={props.onToggle}
    >
      <span className="theme-toggle-icon" aria-hidden="true">{props.theme === 'dark' ? '☾' : '☀'}</span>
      <span>{current}主题</span>
    </button>
  );
}
