import type { DragEvent } from 'react';
import {
  BLOCK_CATALOG,
  type BlockTone, type PageDocument, type ProjectDocument, type TextBlock,
} from '@web3d/project-model';
import type { DropPosition } from '../dnd.ts';
import { BlockBody } from './blocks/BlockBody.tsx';

const TONE_LABEL: Record<BlockTone, string> = { info: '提示', success: '成功', warn: '警告' };

export interface BlockEditorProps {
  block: TextBlock;
  selected: boolean;
  pages: PageDocument[];
  project: ProjectDocument;
  index: number;
  total: number;
  dragging: boolean;
  dropPosition: DropPosition | null;
  onSelect: () => void;
  onChange: (patch: Partial<TextBlock>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
}

/** 文档流页面中的单个文本块行内编辑器（像 Office 一样直接点击修改，无需弹窗或表单分栏）。 */
export function BlockEditor(props: BlockEditorProps) {
  const { block } = props;
  const label = BLOCK_CATALOG.find((item) => item.type === block.type)?.label || block.type;
  const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();

  return (
    <div
      className={`pe-block pe-block-${block.type} ${props.selected ? 'selected' : ''} ${props.dragging ? 'dragging' : ''} ${props.dropPosition ? `drop-${props.dropPosition}` : ''}`}
      data-block-type={block.type}
      onClick={props.onSelect}
      onDragOver={props.onDragOver}
      onDrop={props.onDrop}
    >
      <div className="pe-block-bar">
        <span
          className="pe-drag-handle"
          draggable
          title="拖拽调整文本块顺序"
          onClick={stop}
          onDragStart={props.onDragStart}
          onDragEnd={props.onDragEnd}
        >
          ⋮⋮
        </span>
        <span className="pe-block-type">{label}</span>
        {block.type === 'heading' && (
          <select
            value={block.level}
            aria-label="标题级别"
            onClick={stop}
            onChange={(e) => props.onChange({ level: Number(e.target.value) as 1 | 2 | 3 })}
          >
            <option value={1}>大标题 H1</option>
            <option value={2}>小节 H2</option>
            <option value={3}>小标题 H3</option>
          </select>
        )}
        {block.type === 'callout' && (
          <select
            value={block.tone}
            aria-label="提示框色调"
            onClick={stop}
            onChange={(e) => props.onChange({ tone: e.target.value as BlockTone })}
          >
            {(Object.keys(TONE_LABEL) as BlockTone[]).map((tone) => (
              <option key={tone} value={tone}>{TONE_LABEL[tone]}</option>
            ))}
          </select>
        )}
        <span className="pe-spacer" />
        <button className="row-action" title="上移" disabled={props.index === 0} onClick={(e) => { e.stopPropagation(); props.onMove(-1); }}>↑</button>
        <button className="row-action" title="下移" disabled={props.index === props.total - 1} onClick={(e) => { e.stopPropagation(); props.onMove(1); }}>↓</button>
        <button className="row-action" title="复制文本块 (Ctrl+D)" onClick={(e) => { e.stopPropagation(); props.onDuplicate(); }}>⧉</button>
        <button className="row-action danger" title="删除文本块" onClick={(e) => { e.stopPropagation(); props.onRemove(); }}>×</button>
      </div>
      <BlockBody block={block} pages={props.pages} project={props.project} onChange={props.onChange} />
    </div>
  );
}
