import { useEffect, useMemo, useState } from 'react';
import type { PageDocument, ProjectDocument } from '@web3d/project-model';
import { currentDesktopBridge } from '../../app/desktop-bridge.ts';
import { loadPageThumbnail, peekPageThumbnail, thumbnailCacheKey } from '../../app/page-thumbnail.ts';

export interface PageThumbnailProps {
  project: ProjectDocument;
  page: PageDocument;
  index: number;
}

interface ShotState {
  key: string;
  url: string | null;
  failed: boolean;
}

/**
 * 页面列表里的幻灯片缩略图（仅桌面壳可用）：
 * 内容变化时防抖请求桌面壳离屏渲染（Chromium 截图 + C++ 重采样），按页面内容缓存 data URL。
 * 浏览器版没有 renderThumbnail 时返回 null，由调用方回退到序号 + 图标显示。
 */
export function PageThumbnail({ project, page, index }: PageThumbnailProps) {
  const bridge = useMemo(() => currentDesktopBridge(), []);
  const key = useMemo(
    () => thumbnailCacheKey(project, page, index),
    [project, page, index],
  );
  const [shot, setShot] = useState<ShotState>(() => ({ key, url: peekPageThumbnail(key), failed: false }));
  const current = shot.key === key ? shot : { key, url: peekPageThumbnail(key), failed: false };

  useEffect(() => {
    if (!bridge?.renderThumbnail) return;
    const cached = peekPageThumbnail(key);
    if (cached) {
      setShot({ key, url: cached, failed: false });
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      loadPageThumbnail(bridge, project, page, index, key)
        .then((url) => { if (!cancelled) setShot({ key, url, failed: url === null }); })
        .catch(() => {
          if (cancelled) return;
          // 桌面壳渲染失败（如视口异常）时降级为占位图标，不阻断其他页面
          setShot({ key, url: null, failed: true });
        });
    }, 320);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [bridge, project, page, index, key]);

  if (!bridge?.renderThumbnail) return null;
  if (current.url) {
    return (
      <img
        className="page-thumb"
        src={current.url}
        alt={`${page.title || '未命名'} 缩略图`}
        draggable={false}
      />
    );
  }
  return (
    <span
      className={`page-thumb is-placeholder${current.failed ? ' is-failed' : ''}`}
      aria-hidden="true"
    >
      {current.failed ? '▤' : ''}
    </span>
  );
}
