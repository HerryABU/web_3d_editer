import { useEffect, useState } from 'react';
import { currentDesktopBridge, type DesktopInfoLike, type DesktopNativeLayerLike } from '../../app/desktop-bridge.ts';

/** 顶栏小徽标：在 Electron 桌面壳里显示桌面壳版本与原生扩展（Rust / C++）加载状态，浏览器里不渲染任何内容。 */
export function DesktopBadge() {
  const bridge = currentDesktopBridge();
  const [info, setInfo] = useState<DesktopInfoLike | null>(null);
  const [layers, setLayers] = useState<DesktopNativeLayerLike[]>([]);

  useEffect(() => {
    if (!bridge) return;
    let cancelled = false;
    bridge.info()
      .then((value) => { if (!cancelled) setInfo(value); })
      .catch(() => { /* 桌面壳信息读取失败时保留静态徽标 */ });
    if (bridge.nativeInfo) {
      bridge.nativeInfo()
        .then((value) => { if (!cancelled && Array.isArray(value)) setLayers(value); })
        .catch(() => { /* 原生状态读取失败时不显示指示点 */ });
    }
    return () => { cancelled = true; };
  }, [bridge]);

  if (!bridge) return null;
  const loaded = layers.filter((layer) => layer.loaded).length;
  const allLoaded = layers.length > 0 && loaded === layers.length;
  const layerDetail = layers.map((layer) => `${layer.name} ${layer.loaded ? `✓ ${layer.version || ''}`.trim() : `↩ 回退${layer.error ? `（${layer.error}）` : ''}`}`).join('；');
  const label = info ? `桌面壳 · Electron ${info.versions.electron}` : '桌面壳 · Electron';
  const title = `运行在 Electron 桌面壳中${info ? ` · ${info.platform}` : ''}${layers.length ? ` · 原生 ${loaded}/${layers.length}` : ''}${layerDetail ? `：${layerDetail}` : ''}`;
  return (
    <span className="desktop-badge" data-native-loaded={layers.length ? loaded : undefined} data-native-total={layers.length || undefined} title={title}>
      {label}
      {layers.length > 0 ? (
        <i className={`desktop-native-dot${allLoaded ? ' is-ok' : ' is-fallback'}`} aria-label={`原生扩展 ${loaded}/${layers.length}`} />
      ) : null}
    </span>
  );
}
