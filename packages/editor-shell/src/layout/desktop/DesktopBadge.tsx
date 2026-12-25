import { useEffect, useState } from 'react';
import { currentDesktopBridge, type DesktopInfoLike } from '../../app/desktop-bridge.ts';

/** 顶栏小徽标：在 Electron 桌面壳里显示桌面壳版本，浏览器里不渲染任何内容。 */
export function DesktopBadge() {
  const bridge = currentDesktopBridge();
  const [info, setInfo] = useState<DesktopInfoLike | null>(null);

  useEffect(() => {
    if (!bridge) return;
    let cancelled = false;
    bridge.info()
      .then((value) => { if (!cancelled) setInfo(value); })
      .catch(() => { /* 桌面壳信息读取失败时保留静态徽标 */ });
    return () => { cancelled = true; };
  }, [bridge]);

  if (!bridge) return null;
  const label = info ? `桌面壳 · Electron ${info.versions.electron}` : '桌面壳 · Electron';
  return (
    <span className="desktop-badge" title={`运行在 Electron 桌面壳中${info ? ` · ${info.platform}` : ''}`}>
      {label}
    </span>
  );
}
