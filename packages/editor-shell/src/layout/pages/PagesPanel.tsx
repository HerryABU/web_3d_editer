import { useMemo } from 'react';
import {
  GAME_GOAL_LABELS, modeDescriptor,
  type PageDocument, type PageKind, type ProjectDocument, type ProjectMode,
} from '@web3d/project-model';
import { currentDesktopBridge } from '../../app/desktop-bridge.ts';
import { useListDrag } from '../use-list-drag.ts';
import { pageKindLabel } from './page-kinds.ts';
import { PageThumbnail } from './PageThumbnail.tsx';

const KIND_ICON: Record<PageKind, string> = { slide: '▤', doc: '❐', demo: '◈', level: '🎮' };

export interface PagesPanelProps {
  pages: PageDocument[];
  /** 完整项目文档：桌面壳下用于渲染页面缩略图（省略则只显示序号 + 图标） */
  project?: ProjectDocument;
  selectedPageId: string | null;
  entryPageId?: string | null;
  mode: ProjectMode;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onReorder: (id: string, toIndex: number) => void;
}

/** 左侧「内容」页签：按模式列出页面 / 关卡 / 幻灯片，支持新建、复制、拖拽排序、删除。 */
export function PagesPanel(props: PagesPanelProps) {
  const noun = modeDescriptor(props.mode).pageNoun;
  const drag = useListDrag(props.pages.map((page) => page.id), props.onReorder);
  // 桌面壳提供 renderThumbnail 时用缩略图替代序号 + 图标，避免 240px 侧栏拥挤
  const showThumbnails = useMemo(
    () => Boolean(props.project && currentDesktopBridge()?.renderThumbnail),
    [props.project],
  );
  return (
    <section className="panel pages-panel">
      <div className="panel-heading">
        <span>{noun} ({props.pages.length})</span>
        <button title={`新建${noun}`} onClick={props.onAdd}>+</button>
      </div>
      <div className="pages-list">
        {props.pages.map((page, index) => (
          <div
            key={page.id}
            className={`page-row ${props.selectedPageId === page.id ? 'selected' : ''} ${drag.draggingId === page.id ? 'dragging' : ''} ${drag.dropClassOf(page.id)}`}
            onClick={() => props.onSelect(page.id)}
            title={`${page.subtitle || page.title}（可拖拽调整顺序）`}
            {...drag.draggableProps(page.id)}
          >
            <span className="drag-handle" aria-hidden="true">⋮⋮</span>
            {showThumbnails && props.project ? (
              <PageThumbnail project={props.project} page={page} index={index} />
            ) : (
              <>
                <span className="page-index">{String(index + 1).padStart(2, '0')}</span>
                <span className="page-icon">{KIND_ICON[page.kind] || '▤'}</span>
              </>
            )}
            <div className="page-text">
              <div className="page-title">
                {page.title || '未命名'}
                {props.entryPageId === page.id ? <span className="page-entry-tag">入口</span> : null}
              </div>
              <div className="page-meta">
                {pageKindLabel(page.kind)} · {page.blocks.length} 块
                {page.level ? ` · ${GAME_GOAL_LABELS[page.level.goal]}` : ''}
              </div>
            </div>
            <div className="page-actions">
              <button className="row-action" title="上移" disabled={index === 0} onClick={(e) => { e.stopPropagation(); props.onMove(page.id, -1); }}>↑</button>
              <button className="row-action" title="下移" disabled={index === props.pages.length - 1} onClick={(e) => { e.stopPropagation(); props.onMove(page.id, 1); }}>↓</button>
              <button className="row-action" title="复制" onClick={(e) => { e.stopPropagation(); props.onDuplicate(page.id); }}>⧉</button>
              <button className="row-action danger" title="删除" disabled={props.pages.length <= 1} onClick={(e) => { e.stopPropagation(); props.onRemove(page.id); }}>×</button>
            </div>
          </div>
        ))}
      </div>
      <div className="pages-hint">拖拽页面可调整顺序；点击页面即可选中；在右侧「页面」或中间页面视图编辑文本内容。</div>
    </section>
  );
}
