import { useState, type ReactNode } from 'react';
import type { BreadcrumbItem } from './highlight-model.ts';

export interface WorkbenchActivityItem {
  id: string;
  label: string;
  icon: string;
  badge?: string | number;
}

export interface WorkbenchTab {
  id: string;
  label: string;
  kind?: 'file' | 'view';
  badge?: string;
  dirty?: boolean;
  dataValue?: string;
}

export interface WorkbenchBottomTab {
  id: string;
  label: string;
  badge?: string | number;
}

export interface WorkbenchFrameProps {
  title: string;
  subtitle?: string;
  toolbar?: ReactNode;
  activityItems: WorkbenchActivityItem[];
  defaultActivity?: string | null;
  activeActivity?: string | null;
  onActivityChange?: (id: string | null) => void;
  sidebars: Record<string, ReactNode>;
  sidebarTitles?: Record<string, string>;
  tabs?: WorkbenchTab[];
  activeTab?: string;
  onTabChange?: (id: string) => void;
  tabDataAttrName?: string;
  breadcrumbs?: BreadcrumbItem[];
  onBreadcrumbClick?: (item: BreadcrumbItem) => void;
  bottomTabs?: WorkbenchBottomTab[];
  defaultBottomOpen?: boolean;
  bottomOpen?: boolean;
  onBottomOpenChange?: (open: boolean) => void;
  activeBottom?: string;
  onBottomChange?: (id: string) => void;
  bottomPanels?: Record<string, ReactNode>;
  secondarySidebar?: ReactNode;
  secondaryTitle?: string;
  defaultSecondaryOpen?: boolean;
  statusLeft?: ReactNode;
  statusRight?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  frameDataAttr?: string;
  children: ReactNode;
}

/** VS Code 风格工作台外框：Activity Bar + Primary Sidebar + 标签/面包屑 + 编辑器 + 底部面板 + 检查器侧栏 + 状态栏。 */
export function WorkbenchFrame(props: WorkbenchFrameProps) {
  const {
    title, subtitle, toolbar, activityItems, sidebars, sidebarTitles = {},
    tabs = [], activeTab, onTabChange, tabDataAttrName,
    breadcrumbs = [], onBreadcrumbClick,
    bottomTabs = [], defaultBottomOpen = true, bottomPanels = {},
    bottomOpen: propsBottomOpen, onBottomOpenChange, activeBottom: propsActiveBottom, onBottomChange,
    secondarySidebar, secondaryTitle = '检查器', defaultSecondaryOpen = true,
    statusLeft, statusRight, onClose, closeLabel = '返回画布', frameDataAttr, children,
  } = props;

  const [internalActivity, setInternalActivity] = useState<string | null>(
    props.defaultActivity !== undefined ? props.defaultActivity : activityItems[0]?.id ?? null,
  );
  const [internalBottomOpen, setInternalBottomOpen] = useState(defaultBottomOpen);
  const [bottomHeight, setBottomHeight] = useState(205);
  const [internalActiveBottom, setInternalActiveBottom] = useState<string>(bottomTabs[0]?.id || '');
  const bottomOpen = propsBottomOpen !== undefined ? propsBottomOpen : internalBottomOpen;
  const setBottomOpen = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(bottomOpen) : updater;
    setInternalBottomOpen(next);
    onBottomOpenChange?.(next);
  };
  const activeBottom = propsActiveBottom !== undefined ? propsActiveBottom : internalActiveBottom;
  const setActiveBottom = (id: string) => {
    setInternalActiveBottom(id);
    onBottomChange?.(id);
  };
  const [secondaryOpen, setSecondaryOpen] = useState(defaultSecondaryOpen);

  const activeActivity = props.activeActivity !== undefined ? props.activeActivity : internalActivity;
  const setActivity = (id: string | null) => {
    setInternalActivity(id);
    props.onActivityChange?.(id);
  };

  const bottomTabIds = bottomTabs.map((t) => t.id);
  const resolvedBottom = bottomTabIds.includes(activeBottom) ? activeBottom : (bottomTabs[0]?.id || '');

  const startBottomResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = bottomHeight;
    const onMove = (ev: PointerEvent) => {
      setBottomHeight(Math.max(110, Math.min(520, startH + (startY - ev.clientY))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      className="wb-frame"
      data-workbench-frame={frameDataAttr || title}
      {...(frameDataAttr ? { [frameDataAttr]: '' } : {})}
    >
      <div className="wb-titlebar">
        <div className="wb-title-left">
          <span className="wb-brand-mark">⌘</span>
          <strong>{title}</strong>
          {subtitle && <span className="wb-title-sub">{subtitle}</span>}
        </div>
        <div className="wb-title-right">
          {bottomTabs.length > 0 && (
            <button type="button" className={`wb-chrome-btn${bottomOpen ? ' on' : ''}`} onClick={() => setBottomOpen((v) => !v)} title="切换底部面板">
              {bottomOpen ? '收起面板' : '展开面板'}
            </button>
          )}
          {secondarySidebar && (
            <button type="button" className={`wb-chrome-btn${secondaryOpen ? ' on' : ''}`} onClick={() => setSecondaryOpen((v) => !v)}>
              {secondaryOpen ? `隐藏${secondaryTitle}` : `显示${secondaryTitle}`}
            </button>
          )}
          {onClose && (
            <button type="button" className="wb-close-btn" onClick={onClose} title={closeLabel} data-workbench-close>
              × {closeLabel}
            </button>
          )}
        </div>
      </div>

      {toolbar && <div className="wb-toolbar">{toolbar}</div>}

      <div className="wb-body">
        <nav className="wb-activity-bar" aria-label="工作台活动栏">
          {activityItems.map((item) => {
            const active = activeActivity === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`wb-activity-btn${active ? ' active' : ''}`}
                title={item.label}
                data-activity={item.id}
                onClick={() => setActivity(active ? null : item.id)}
              >
                <span className="wb-activity-icon">{item.icon}</span>
                <span className="wb-activity-label">{item.label.slice(0, 2)}</span>
                {item.badge !== undefined && item.badge !== '' && <span className="wb-activity-badge">{item.badge}</span>}
              </button>
            );
          })}
        </nav>

        {activeActivity && sidebars[activeActivity] && (
          <aside className="wb-sidebar" data-wb-sidebar={activeActivity}>
            <div className="wb-side-head">
              <span>{sidebarTitles[activeActivity] || activityItems.find((i) => i.id === activeActivity)?.label}</span>
              <button type="button" onClick={() => setActivity(null)} title="隐藏侧边栏">×</button>
            </div>
            <div className="wb-side-content">{sidebars[activeActivity]}</div>
          </aside>
        )}

        <section className="wb-center">
          {tabs.length > 0 && (
            <div className="wb-editor-tabs" role="tablist">
              {tabs.map((t) => {
                const isActive = t.id === activeTab;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`wb-editor-tab kind-${t.kind || 'view'}${isActive ? ' active' : ''}`}
                    onClick={() => onTabChange?.(t.id)}
                    title={t.id}
                    {...(t.kind === 'file' && tabDataAttrName ? { [tabDataAttrName]: t.dataValue ?? t.id } : {})}
                  >
                    <span className={`wb-tab-dot ${t.kind === 'file' ? 'file' : 'view'}`}>{t.kind === 'file' ? '≡' : '✦'}</span>
                    <span className="wb-tab-label">{t.label}</span>
                    {t.badge && <span className="wb-tab-badge">{t.badge}</span>}
                  </button>
                );
              })}
            </div>
          )}

          {breadcrumbs.length > 0 && (
            <div className="wb-breadcrumbs" data-wb-breadcrumbs>
              {breadcrumbs.map((b, idx) => (
                <span key={`${b.label}:${idx}`} className="wb-crumb-wrap">
                  {idx > 0 && <span className="wb-crumb-sep">›</span>}
                  {b.id !== null ? (
                    <button type="button" className="wb-crumb" onClick={() => onBreadcrumbClick?.(b)}>{b.label}</button>
                  ) : <span className="wb-crumb muted">{b.label}</span>}
                </span>
              ))}
            </div>
          )}

          <div className="wb-editor-area">{children}</div>

          {bottomTabs.length > 0 && bottomOpen && (
            <div className="wb-bottom-panel" style={{ height: bottomHeight }}>
              <div className="wb-bottom-resizer" onPointerDown={startBottomResize} title="拖动调整面板高度" />
              <div className="wb-bottom-tabs">
                {bottomTabs.map((bt) => (
                  <button
                    key={bt.id}
                    type="button"
                    className={`wb-bottom-tab${bt.id === resolvedBottom ? ' active' : ''}`}
                    onClick={() => setActiveBottom(bt.id)}
                    data-bottom-tab={bt.id}
                  >
                    {bt.label}{bt.badge !== undefined && bt.badge !== '' && <span className="wb-bottom-badge">{bt.badge}</span>}
                  </button>
                ))}
                <span className="wb-bottom-spacer" />
                <button type="button" className="wb-bottom-chevron" onClick={() => setBottomOpen(false)} title="收起底部面板">⌄</button>
              </div>
              <div className="wb-bottom-body">{bottomPanels[resolvedBottom] || null}</div>
            </div>
          )}
        </section>

        {secondarySidebar && secondaryOpen && (
          <aside className="wb-secondary" data-wb-secondary>
            <div className="wb-side-head"><span>{secondaryTitle}</span></div>
            <div className="wb-secondary-content">{secondarySidebar}</div>
          </aside>
        )}
      </div>

      <footer className="wb-statusbar">
        <div className="wb-status-left">
          {bottomTabs.length > 0 && (
            <button type="button" className="wb-status-btn" onClick={() => setBottomOpen((v) => !v)} title="底部面板">
              {bottomOpen ? '▾' : '▸'} 面板
            </button>
          )}
          {statusLeft}
        </div>
        <div className="wb-status-right">{statusRight}</div>
      </footer>
    </div>
  );
}
