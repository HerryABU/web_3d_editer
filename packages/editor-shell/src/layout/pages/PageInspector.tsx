import {
  PAGE_KIND_CATALOG, modeDescriptor,
  type BlockType, type GameLevelConfig, type PageDocument, type PageKind, type ProjectMode,
  type SlideLayoutDescriptor,
} from '@web3d/project-model';
import { LevelConfigEditor } from '../page-editor/LevelConfigEditor.tsx';
import { LayoutBar } from '../page-editor/LayoutBar.tsx';
import { BlockOutline } from './BlockOutline.tsx';
import { allowedPageKinds } from './page-kinds.ts';

export interface PageInspectorProps {
  page: PageDocument | null;
  pageIndex: number;
  pageCount: number;
  mode: ProjectMode;
  selectedBlockId: string | null;
  onUpdatePage: (patch: Partial<Pick<PageDocument, 'title' | 'subtitle' | 'kind'>>) => void;
  onUpdateLevel: (patch: Partial<GameLevelConfig>) => void;
  onApplyLayout: (layoutId: SlideLayoutDescriptor['id']) => void;
  onSelectBlock: (id: string) => void;
  onAddBlock: (type: BlockType) => void;
  onMoveBlock: (id: string, direction: -1 | 1) => void;
  onRemoveBlock: (id: string) => void;
  onDuplicateBlock: (id: string) => void;
  onReorderBlock: (id: string, toIndex: number) => void;
  onDuplicatePage: () => void;
  onRemovePage: () => void;
  onOpenEditor: () => void;
}

/** 右侧「页面」页签：页面元信息、关卡参数、文本块大纲。 */
export function PageInspector(props: PageInspectorProps) {
  const { page, mode } = props;
  if (!page) {
    return <div className="inspector-empty">{modeDescriptor(mode).pageNoun}尚未创建，请在左侧内容面板新建。</div>;
  }
  const kinds = allowedPageKinds(mode);
  return (
    <div className="inspector-body page-inspector">
      <div className="inspector-section">
        <div className="inspector-section-title">
          <span>{modeDescriptor(mode).pageNoun} {String(props.pageIndex + 1).padStart(2, '0')} / {String(props.pageCount).padStart(2, '0')}</span>
          <span className="component-badge">{page.id}</span>
        </div>
        <label className="pe-field">
          <span>标题</span>
          <input value={page.title} onChange={(e) => props.onUpdatePage({ title: e.target.value })} />
        </label>
        <label className="pe-field">
          <span>副标题</span>
          <input value={page.subtitle} placeholder="可选" onChange={(e) => props.onUpdatePage({ subtitle: e.target.value })} />
        </label>
        {kinds.length > 1 && (
          <label className="pe-field">
            <span>页面类型</span>
            <select value={page.kind} onChange={(e) => props.onUpdatePage({ kind: e.target.value as PageKind })}>
              {PAGE_KIND_CATALOG.filter((entry) => kinds.includes(entry.kind)).map((entry) => (
                <option key={entry.kind} value={entry.kind}>{entry.label} — {entry.summary}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {page.kind === 'level' && page.level && (
        <div className="inspector-section">
          <div className="inspector-section-title"><span>关卡配置</span></div>
          <LevelConfigEditor level={page.level} onChange={props.onUpdateLevel} />
        </div>
      )}
      {page.kind !== 'level' && (
        <div className="inspector-section pe-layout-inspector">
          <div className="inspector-section-title"><span>一键版式</span></div>
          <LayoutBar page={page} onApply={props.onApplyLayout} />
        </div>
      )}
      <div className="inspector-section">
        <div className="inspector-section-title"><span>文本块 ({page.blocks.length})</span></div>
        <BlockOutline
          blocks={page.blocks}
          selectedBlockId={props.selectedBlockId}
          onSelectBlock={props.onSelectBlock}
          onAddBlock={props.onAddBlock}
          onMoveBlock={props.onMoveBlock}
          onRemoveBlock={props.onRemoveBlock}
          onDuplicateBlock={props.onDuplicateBlock}
          onReorderBlock={props.onReorderBlock}
        />
      </div>
      <div className="inspector-section page-inspector-actions">
        <button className="primary" onClick={props.onOpenEditor}>打开页面编辑视图</button>
        <button onClick={props.onDuplicatePage}>复制页面</button>
        <button className="danger" disabled={props.pageCount <= 1} onClick={props.onRemovePage}>删除页面</button>
      </div>
    </div>
  );
}
