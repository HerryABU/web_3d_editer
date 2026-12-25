import {
  GAME_GOAL_LABELS, PAGE_KIND_CATALOG, modeDescriptor,
  type PageDocument, type PageKind, type ProjectMode,
} from '@web3d/project-model';

const KIND_ICON: Record<PageKind, string> = { slide: '▤', doc: '❐', demo: '◈', level: '🎮' };

export function pageKindLabel(kind: PageKind): string {
  return PAGE_KIND_CATALOG.find((item) => item.kind === kind)?.label || kind;
}

export interface PagesPanelProps {
  pages: PageDocument[];
  selectedPageId: string | null;
  mode: ProjectMode;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
}

/** 左侧「内容」页签：按模式列出页面 / 关卡 / 幻灯片，支持新建、复制、排序、删除。 */
export function PagesPanel(props: PagesPanelProps) {
  const noun = modeDescriptor(props.mode).pageNoun;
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
            className={`page-row ${props.selectedPageId === page.id ? 'selected' : ''}`}
            onClick={() => props.onSelect(page.id)}
            title={page.subtitle || page.title}
          >
            <span className="page-index">{String(index + 1).padStart(2, '0')}</span>
            <span className="page-icon">{KIND_ICON[page.kind] || '▤'}</span>
            <div className="page-text">
              <div className="page-title">{page.title || '未命名'}</div>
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
      <div className="pages-hint">点击页面即可选中；在右侧「页面」或中间页面视图编辑文本内容。</div>
    </section>
  );
}
