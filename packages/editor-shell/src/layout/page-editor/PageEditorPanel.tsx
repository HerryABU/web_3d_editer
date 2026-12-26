import {
  defaultBlockFrame, FREE_SLIDE_CANVAS, modeDescriptor,
  type BlockType, type GameLevelConfig, type PageDocument, type PageKind, type ProjectDocument,
  type SlideLayoutDescriptor, type TextBlock,
} from '@web3d/project-model';
import { SlideCanvas } from './canvas/SlideCanvas.tsx';
import { allowedPageKinds, pageKindLabel } from '../pages/page-kinds.ts';
import { useListDrag } from '../use-list-drag.ts';
import { BlockEditor } from './BlockEditor.tsx';
import { LevelConfigEditor } from './LevelConfigEditor.tsx';
import { PageRibbon } from './ribbon/PageRibbon.tsx';

export interface PageEditorPanelProps {
  project: ProjectDocument;
  page: PageDocument | null;
  pageIndex: number;
  selectedBlockId: string | null;
  selectedEntityId: string | null;
  onSelectPage: (id: string) => void;
  onUpdatePage: (patch: Partial<Pick<PageDocument, 'title' | 'subtitle' | 'kind' | 'canvas'>>) => void;
  onUpdateLevel: (patch: Partial<GameLevelConfig>) => void;
  onApplyLayout: (layoutId: SlideLayoutDescriptor['id']) => void;
  onSelectBlock: (id: string | null) => void;
  onAddBlock: (type: BlockType, patch?: Partial<TextBlock>) => void;
  onUpdateBlock: (blockId: string, patch: Partial<TextBlock>) => void;
  onMoveBlock: (blockId: string, direction: -1 | 1) => void;
  onRemoveBlock: (blockId: string) => void;
  onDuplicateBlock: (blockId: string) => void;
  onReorderBlock: (blockId: string, toIndex: number) => void;
  onSetVariable: (name: string, value: number) => void;
  onSetEntryPage: (pageId: string | null) => void;
  onOpenViewport: () => void;
  /** Office 一体化功能区模式下隐藏内部 PageRibbon，避免重复选项卡 */
  hideRibbon?: boolean;
}

/** 中间「页面编辑」视图：像 PPT / Word 一样在纸面上直接编辑标题与文本块，支持拖拽排序与一键版式。 */
export function PageEditorPanel(props: PageEditorPanelProps) {
  const { project, page } = props;
  const hideRibbon = props.hideRibbon === true;
  const blockIds = page ? page.blocks.map((block) => block.id) : [];
  const drag = useListDrag(blockIds, props.onReorderBlock);
  const total = project.pages.length;
  const mode = modeDescriptor(project.mode);
  if (!page) {
    return (
      <section className="page-editor">
        <div className="inspector-empty">当前模式还没有{mode.pageNoun}，请在左侧内容面板新建。</div>
      </section>
    );
  }
  const kinds = allowedPageKinds(project.mode);
  const prevPage = project.pages[props.pageIndex - 1];
  const nextPage = project.pages[props.pageIndex + 1];
  const selectedBlock = page.blocks.find((block) => block.id === props.selectedBlockId) || null;
  const isFreeCanvas = page.canvas?.mode === 'free';
  const maxZ = page.blocks.reduce((max, block) => Math.max(max, block.frame?.z ?? 0), 0);
  const handleAddBlock = (type: BlockType, patch?: Partial<TextBlock>) => {
    props.onAddBlock(type, isFreeCanvas && !patch?.frame
      ? { ...patch, frame: defaultBlockFrame(type, page.blocks.length, maxZ + 1) }
      : patch);
  };

  return (
    <section className="page-editor">
      <div className="page-editor-toolbar">
        <span className="viewport-badge">页面编辑 · {mode.pageNoun} {String(props.pageIndex + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</span>
        <button disabled={!prevPage} onClick={() => prevPage && props.onSelectPage(prevPage.id)}>← 上一页</button>
        <button disabled={!nextPage} onClick={() => nextPage && props.onSelectPage(nextPage.id)}>下一页 →</button>
        <span className="pe-hint">{isFreeCanvas
          ? 'PPT 式 16:9 画布：单击选中并拖动，双击编辑文字，拖拽角/边缩放，方向键微调'
          : '像编辑幻灯片 / Word 一样：直接点击文字修改，拖拽左侧「⋮⋮」调整块顺序，Ctrl+D 复制选中块'}</span>
        {!isFreeCanvas && (
          <button data-flow-to-canvas onClick={() => props.onUpdatePage({ canvas: { ...FREE_SLIDE_CANVAS } })}>切为 16:9 自由画布</button>
        )}
      </div>
      {!hideRibbon && <PageRibbon
        project={project}
        page={page}
        selectedBlock={selectedBlock}
        selectedEntityId={props.selectedEntityId}
        onAddBlock={handleAddBlock}
        onSetVariable={props.onSetVariable}
        onApplyLayout={props.onApplyLayout}
        onOpenViewport={props.onOpenViewport}
        onFocusSelectedEntity={(block) => {
          if (props.selectedEntityId) props.onUpdateBlock(block.id, { focusEntityId: props.selectedEntityId });
        }}
      />}
      {isFreeCanvas ? (
        <>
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
        </>
      ) : (
      <div className="page-editor-stage">
        <article className={`pe-sheet pe-mode-${project.mode}`}>
          <div className="pe-sheet-head">
            <span className="pe-kind">{mode.pageNoun} · {pageKindLabel(page.kind)}</span>
            {kinds.length > 1 && (
              <select
                className="pe-kind-select"
                value={page.kind}
                aria-label="页面类型"
                onChange={(e) => props.onUpdatePage({ kind: e.target.value as PageKind })}
              >
                {kinds.map((kind) => (
                  <option key={kind} value={kind}>{pageKindLabel(kind)}</option>
                ))}
              </select>
            )}
          </div>
          {project.mode === 'game' && (
            <div className={`pe-entry-bar ${page.id === project.entryPageId && page.kind === 'level' ? 'is-entry' : ''}`} data-game-entry={page.id}>
              {page.id === project.entryPageId && page.kind === 'level' ? (
                <>
                  <span className="pe-entry-badge">★ 游戏入口</span>
                  <span className="pe-entry-hint">导出项目从这一关开始，会生成 src/game/entry.ts 等多文件结构</span>
                  <button className="pe-entry-clear" data-clear-entry onClick={() => props.onSetEntryPage(null)}>取消入口</button>
                </>
              ) : (
                <>
                  <button
                    className="pe-entry-set"
                    data-set-entry={page.id}
                    disabled={page.kind !== 'level'}
                    title={page.kind === 'level' ? '把当前关卡设为游戏入口' : '只有关卡页可以设为游戏入口'}
                    onClick={() => props.onSetEntryPage(page.id)}
                  >
                    设为游戏入口
                  </button>
                  <span className="pe-entry-hint">
                    {project.entryPageId ? '当前入口是另一张关卡页；可改设为这一关' : '游戏模式需要先定义入口关卡，之后才能预览与导出多文件项目'}
                  </span>
                </>
              )}
            </div>
          )}
          <input
            className="pe-title-input"
            value={page.title}
            placeholder="点击输入页面标题"
            aria-label="页面标题"
            onChange={(e) => props.onUpdatePage({ title: e.target.value })}
          />
          <input
            className="pe-subtitle-input"
            value={page.subtitle}
            placeholder="副标题 / 一句话说明（可选）"
            aria-label="页面副标题"
            onChange={(e) => props.onUpdatePage({ subtitle: e.target.value })}
          />
          {page.kind === 'level' && page.level && (
            <div className="pe-level-box">
              <LevelConfigEditor level={page.level} onChange={props.onUpdateLevel} />
            </div>
          )}
          <div className="pe-blocks">
            {page.blocks.map((block, index) => (
              <BlockEditor
                key={block.id}
                block={block}
                selected={props.selectedBlockId === block.id}
                pages={project.pages}
                project={project}
                index={index}
                total={page.blocks.length}
                dragging={drag.draggingId === block.id}
                dropPosition={drag.dropHint && drag.dropHint.id === block.id ? drag.dropHint.position : null}
                onSelect={() => props.onSelectBlock(block.id)}
                onChange={(patch) => props.onUpdateBlock(block.id, patch)}
                onMove={(direction) => props.onMoveBlock(block.id, direction)}
                onRemove={() => props.onRemoveBlock(block.id)}
                onDuplicate={() => props.onDuplicateBlock(block.id)}
                onDragStart={drag.startDrag(block.id)}
                onDragEnd={drag.endDrag}
                onDragOver={drag.dragOver(block.id)}
                onDrop={drag.drop(block.id)}
              />
            ))}
            {page.blocks.length === 0 && (
              <div className="pe-empty">这一页还是空白页。先用上方「插入」像 PPT 一样添加文本框、图形条、公式；需要 3D 模型与运动时再插入「3D 演示」。</div>
            )}
          </div>
        </article>
      </div>
      )}
    </section>
  );
}
