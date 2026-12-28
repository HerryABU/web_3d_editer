import {
  defaultBlockFrame, modeDescriptor,
  type BlockType, type PageDocument, type ProjectDocument, type TextBlock,
} from '@web3d/project-model';
import { SlideCanvas } from './canvas/SlideCanvas.tsx';

export interface PageEditorPanelProps {
  project: ProjectDocument;
  page: PageDocument | null;
  pageIndex: number;
  selectedBlockId: string | null;
  selectedEntityId: string | null;
  onSelectPage: (id: string) => void;
  onUpdatePage: (patch: Partial<Pick<PageDocument, 'title' | 'subtitle' | 'kind' | 'canvas'>>) => void;
  onSelectBlock: (id: string | null) => void;
  onAddBlock: (type: BlockType, patch?: Partial<TextBlock>) => void;
  onUpdateBlock: (blockId: string, patch: Partial<TextBlock>) => void;
  onRemoveBlock: (blockId: string) => void;
  onDuplicateBlock: (blockId: string) => void;
  onSetEntryPage: (pageId: string | null) => void;
}

/** 中间「页面编辑」视图：PPT 式 16:9 幻灯片画布，所有页面统一自由排版，不提供 Word 文档流模式。 */
export function PageEditorPanel(props: PageEditorPanelProps) {
  const { project, page } = props;
  const mode = modeDescriptor(project.mode);
  if (!page) {
    return (
      <section className="page-editor">
        <div className="inspector-empty">当前模式还没有{mode.pageNoun}，请在左侧内容面板新建。</div>
      </section>
    );
  }
  const total = project.pages.length;
  const prevPage = project.pages[props.pageIndex - 1];
  const nextPage = project.pages[props.pageIndex + 1];
  const maxZ = page.blocks.reduce((max, block) => Math.max(max, block.frame?.z ?? 0), 0);
  const handleAddBlock = (type: BlockType, patch?: Partial<TextBlock>) => {
    props.onAddBlock(type, !patch?.frame
      ? { ...patch, frame: defaultBlockFrame(type, page.blocks.length, maxZ + 1) }
      : patch);
  };

  return (
    <section className="page-editor" data-editor-paradigm="ppt-slide">
      <div className="page-editor-toolbar">
        <span className="viewport-badge">幻灯片 · {mode.pageNoun} {String(props.pageIndex + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</span>
        <button disabled={!prevPage} onClick={() => prevPage && props.onSelectPage(prevPage.id)}>← 上一页</button>
        <button disabled={!nextPage} onClick={() => nextPage && props.onSelectPage(nextPage.id)}>下一页 →</button>
        <span className="pe-hint">PPT 式 16:9 画布：单击选中并拖动，双击编辑文字，拖拽角/边缩放，方向键微调</span>
      </div>
      {project.mode === 'game' && (
        <div className={`pe-free-entry ${page.id === project.entryPageId && page.kind === 'level' ? 'is-entry' : ''}`}>
          {page.id === project.entryPageId && page.kind === 'level' ? (
            <><span className="pe-entry-badge">★ 游戏入口</span><button className="pe-entry-clear" data-clear-entry onClick={() => props.onSetEntryPage(null)}>取消入口</button></>
          ) : (
            <button className="pe-entry-set" data-set-entry={page.id} disabled={page.kind !== 'level'} onClick={() => props.onSetEntryPage(page.id)}>设为游戏入口</button>
          )}
        </div>
      )}
      <SlideCanvas
        page={page}
        project={project}
        selectedBlockId={props.selectedBlockId}
        onSelectBlock={props.onSelectBlock}
        onUpdateBlock={props.onUpdateBlock}
        onRemoveBlock={props.onRemoveBlock}
        onDuplicateBlock={props.onDuplicateBlock}
        onAddBlock={handleAddBlock}
        onUpdatePage={props.onUpdatePage}
      />
    </section>
  );
}
