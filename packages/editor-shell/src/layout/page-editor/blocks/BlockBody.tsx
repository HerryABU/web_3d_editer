import { useMemo } from 'react';
import { isWidgetBlock, type ButtonAction, type PageDocument, type ProjectDocument, type TextBlock } from '@web3d/project-model';
import { projectScope } from '../../../app/project-variables.ts';
import { ControlEditor } from './ControlEditor.tsx';
import { FormulaEditor } from './FormulaEditor.tsx';
import { HtmlWidgetEditor } from './HtmlWidgetEditor.tsx';
import { Scene3dEditor } from './Scene3dEditor.tsx';
import { ShapeBarEditor } from './ShapeBarEditor.tsx';
import { StateTextEditor } from './StateTextEditor.tsx';
import { TextboxEditor } from './TextboxEditor.tsx';

const ACTION_LABEL: Record<ButtonAction, string> = {
  next: '下一页', prev: '上一页', restart: '重新开始', jump: '跳转到指定页',
};

export interface BlockBodyProps {
  block: TextBlock;
  pages: PageDocument[];
  project: ProjectDocument;
  onChange: (patch: Partial<TextBlock>) => void;
}

/** 所有块类型的行内编辑器：在 16:9 PPT 幻灯片画布上直接修改内容。 */
export function BlockBody(props: BlockBodyProps) {
  const { block } = props;
  const scope = useMemo(() => projectScope(props.project), [props.project]);

  if (isWidgetBlock(block)) return <HtmlWidgetEditor block={block} onChange={props.onChange} />;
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
    case 'dropdown':
    case 'input':
    case 'checkbox':
    case 'slider':
      return <ControlEditor block={block} pages={props.pages} onChange={props.onChange} />;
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
  }
}
