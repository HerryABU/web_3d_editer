import { useMemo, type DragEvent } from 'react';
import {
  BLOCK_CATALOG,
  type BlockTone, type ButtonAction, type PageDocument, type ProjectDocument, type TextBlock,
} from '@web3d/project-model';
import { projectScope } from '../../app/project-variables.ts';
import type { DropPosition } from '../dnd.ts';
import { FormulaEditor } from './blocks/FormulaEditor.tsx';
import { Scene3dEditor } from './blocks/Scene3dEditor.tsx';
import { ShapeBarEditor } from './blocks/ShapeBarEditor.tsx';
import { StateTextEditor } from './blocks/StateTextEditor.tsx';
import { TextboxEditor } from './blocks/TextboxEditor.tsx';

const ACTION_LABEL: Record<ButtonAction, string> = {
  next: '下一页', prev: '上一页', restart: '重新开始', jump: '跳转到指定页',
};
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

/** 单个文本块的行内编辑器（像 Office 一样直接点击修改，无需弹窗或表单分栏）。 */
export function BlockEditor(props: BlockEditorProps) {
  const { block } = props;
  const label = BLOCK_CATALOG.find((item) => item.type === block.type)?.label || block.type;
  const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();
  const scope = useMemo(() => projectScope(props.project), [props.project]);

  const body = (() => {
    switch (block.type) {
      case 'heading':
        return (
          <input
            className={`pe-heading-input level-${block.level}`}
            value={block.text}
            placeholder="标题文字"
            aria-label="标题文字"
            onChange={(e) => props.onChange({ text: e.target.value })}
          />
        );
      case 'paragraph':
        return (
          <textarea
            className="pe-paragraph-input"
            value={block.text}
            rows={2}
            placeholder="正文段落"
            aria-label="正文段落"
            onChange={(e) => props.onChange({ text: e.target.value })}
          />
        );
      case 'bullets':
        return (
          <textarea
            className="pe-paragraph-input"
            value={block.items.join('\n')}
            rows={Math.max(2, block.items.length)}
            placeholder="每行一条要点"
            aria-label="要点列表（每行一条）"
            onChange={(e) => props.onChange({ items: e.target.value.split('\n') })}
          />
        );
      case 'callout':
        return (
          <div className={`pe-callout-row tone-${block.tone}`}>
            <textarea
              className="pe-paragraph-input"
              value={block.text}
              rows={2}
              placeholder="强调说明文字"
              aria-label="提示框文字"
              onChange={(e) => props.onChange({ text: e.target.value })}
            />
          </div>
        );
      case 'stat':
        return (
          <div className="pe-stat-row">
            <input value={block.label} placeholder="标签" aria-label="数据卡标签" onChange={(e) => props.onChange({ label: e.target.value })} />
            <input value={block.value} placeholder="数值" aria-label="数据卡数值" onChange={(e) => props.onChange({ value: e.target.value })} />
          </div>
        );
      case 'button':
        return (
          <div className="pe-button-row">
            <input value={block.label} placeholder="按钮文字" aria-label="按钮文字" onChange={(e) => props.onChange({ label: e.target.value })} />
            <select value={block.action} aria-label="按钮动作" onChange={(e) => props.onChange({ action: e.target.value as ButtonAction })}>
              {(Object.keys(ACTION_LABEL) as ButtonAction[]).map((action) => (
                <option key={action} value={action}>{ACTION_LABEL[action]}</option>
              ))}
            </select>
            {block.action === 'jump' && (
              <select value={block.targetPageId || ''} aria-label="跳转目标页面" onChange={(e) => props.onChange({ targetPageId: e.target.value || undefined })}>
                <option value="">选择目标页面</option>
                {props.pages.map((page) => <option key={page.id} value={page.id}>{page.title}</option>)}
              </select>
            )}
          </div>
        );
      case 'textbox':
        return <TextboxEditor block={block} scope={scope} onChange={props.onChange} />;
      case 'shape':
        return <ShapeBarEditor block={block} onChange={props.onChange} />;
      case 'formula':
        return <FormulaEditor block={block} scope={scope} onChange={props.onChange} />;
      case 'stateText':
        return <StateTextEditor block={block} scope={scope} onChange={props.onChange} />;
      case 'scene3d':
        return <Scene3dEditor block={block} scene={props.project.scene} onChange={props.onChange} />;
      default:
        return null;
    }
  })();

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
      {body}
    </div>
  );
}
