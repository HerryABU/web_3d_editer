import { BLOCK_CATALOG, blockSummary, type BlockType, type TextBlock } from '@web3d/project-model';
import { AddBlockBar } from '../page-editor/AddBlockBar.tsx';
import { useListDrag } from '../use-list-drag.ts';

export interface BlockOutlineProps {
  blocks: TextBlock[];
  selectedBlockId: string | null;
  onSelectBlock: (id: string) => void;
  onAddBlock: (type: BlockType) => void;
  onMoveBlock: (id: string, direction: -1 | 1) => void;
  onRemoveBlock: (id: string) => void;
  onDuplicateBlock: (id: string) => void;
  onReorderBlock: (id: string, toIndex: number) => void;
}

/** 文本块大纲：快速添加、选中、拖拽排序、复制、删除（与页面编辑视图共享同一套页面数据）。 */
export function BlockOutline(props: BlockOutlineProps) {
  const drag = useListDrag(props.blocks.map((block) => block.id), props.onReorderBlock);
  return (
    <div className="block-outline">
      <AddBlockBar onAdd={props.onAddBlock} />
      {props.blocks.length === 0 && <div className="outline-empty">该页面还没有文本块，点击上方按钮添加。</div>}
      {props.blocks.map((block, index) => (
        <div
          key={block.id}
          className={`outline-row ${props.selectedBlockId === block.id ? 'selected' : ''} ${drag.draggingId === block.id ? 'dragging' : ''} ${drag.dropClassOf(block.id)}`}
          onClick={() => props.onSelectBlock(block.id)}
          {...drag.draggableProps(block.id)}
        >
          <span className="drag-handle" aria-hidden="true">⋮⋮</span>
          <span className="outline-index">{index + 1}</span>
          <span className="outline-type">{BLOCK_CATALOG.find((item) => item.type === block.type)?.label || block.type}</span>
          <span className="outline-summary">{blockSummary(block) || '（空）'}</span>
          <button className="row-action" title="上移" disabled={index === 0} onClick={(e) => { e.stopPropagation(); props.onMoveBlock(block.id, -1); }}>↑</button>
          <button className="row-action" title="下移" disabled={index === props.blocks.length - 1} onClick={(e) => { e.stopPropagation(); props.onMoveBlock(block.id, 1); }}>↓</button>
          <button className="row-action" title="复制文本块" onClick={(e) => { e.stopPropagation(); props.onDuplicateBlock(block.id); }}>⧉</button>
          <button className="row-action danger" title="删除" onClick={(e) => { e.stopPropagation(); props.onRemoveBlock(block.id); }}>×</button>
        </div>
      ))}
    </div>
  );
}
