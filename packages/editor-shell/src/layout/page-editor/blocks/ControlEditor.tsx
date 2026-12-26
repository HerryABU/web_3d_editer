import type { ControlBlock, TextBlock } from '@web3d/project-model';
import type { ButtonAction } from '@web3d/project-model';

const ACTION_LABEL: Record<ButtonAction, string> = {
  next: '下一页', prev: '上一页', restart: '重新开始', jump: '跳转到指定页',
};

export interface ControlEditorProps {
  block: ControlBlock;
  pages: Array<{ id: string; title: string }>;
  onChange: (patch: Partial<TextBlock>) => void;
}

/** 按钮 / 下拉 / 输入 / 复选 / 滑块的行内属性编辑（文档流与自由画布共用）。 */
export function ControlEditor(props: ControlEditorProps) {
  const { block, onChange } = props;
  return (
    <div className="pe-control-editor">
      <div className="pe-control-row">
        <input value={block.label} placeholder="控件标签" aria-label="控件标签" onChange={(e) => onChange({ label: e.target.value })} />
        <input value={block.variable || ''} placeholder="绑定变量名" aria-label="绑定变量名" onChange={(e) => onChange({ variable: e.target.value || undefined })} />
      </div>
      {block.type === 'dropdown' && (
        <textarea
          value={(block.options || []).join('\n')} rows={2} placeholder="每行一个选项"
          aria-label="下拉选项（每行一个）" onChange={(e) => onChange({ options: e.target.value.split('\n') })}
        />
      )}
      {block.type === 'input' && (
        <input value={block.placeholder || ''} placeholder="输入提示文案" aria-label="输入提示" onChange={(e) => onChange({ placeholder: e.target.value })} />
      )}
      {block.type === 'slider' && (
        <div className="pe-control-row">
          <label>最小<input type="number" value={block.min ?? 0} onChange={(e) => onChange({ min: Number(e.target.value) })} /></label>
          <label>最大<input type="number" value={block.max ?? 100} onChange={(e) => onChange({ max: Number(e.target.value) })} /></label>
          <label>步长<input type="number" value={block.step ?? 1} onChange={(e) => onChange({ step: Number(e.target.value) })} /></label>
        </div>
      )}
      {block.type !== 'slider' && (
        <div className="pe-control-row">
          <select value={block.action || ''} aria-label="控件动作" onChange={(e) => onChange({ action: (e.target.value || undefined) as ButtonAction | undefined })}>
            <option value="">仅更新变量</option>
            {(Object.keys(ACTION_LABEL) as ButtonAction[]).map((action) => <option key={action} value={action}>{ACTION_LABEL[action]}</option>)}
          </select>
          {block.action === 'jump' && (
            <select value={block.targetPageId || ''} aria-label="跳转目标页面" onChange={(e) => onChange({ targetPageId: e.target.value || undefined })}>
              <option value="">选择目标页面</option>
              {props.pages.map((page) => <option key={page.id} value={page.id}>{page.title}</option>)}
            </select>
          )}
        </div>
      )}
    </div>
  );
}
