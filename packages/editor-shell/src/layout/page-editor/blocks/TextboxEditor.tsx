import { useMemo } from 'react';
import { renderTemplate } from '@web3d/formula-core';
import type { TextboxBlock } from '@web3d/project-model';

export interface TextboxEditorProps {
  block: TextboxBlock;
  scope: Record<string, number | undefined>;
  onChange: (patch: Partial<TextboxBlock>) => void;
}

/** 文本框编辑器：可自由输入多行文字；开启「动态文本」后 {变量}/{公式} 实时插值。 */
export function TextboxEditor(props: TextboxEditorProps) {
  const { block, scope } = props;
  const rendered = useMemo(
    () => (block.dynamic ? renderTemplate(block.text, scope) : null),
    [block.dynamic, block.text, scope],
  );
  return (
    <div className="pe-textbox-editor">
      <input
        className="pe-textbox-title"
        value={block.title}
        placeholder="文本框标题（可选）"
        aria-label="文本框标题"
        onChange={(event) => props.onChange({ title: event.target.value })}
      />
      <textarea
        className="pe-paragraph-input"
        value={block.text}
        rows={3}
        placeholder="输入文本框内容"
        aria-label="文本框内容"
        onChange={(event) => props.onChange({ text: event.target.value })}
      />
      <div className="pe-textbox-dynamic-row">
        <label className="pe-inline-check" title="用 {变量} 或 {表达式} 输出动态数字 / 文本">
          <input
            type="checkbox"
            checked={block.dynamic}
            onChange={(event) => props.onChange({ dynamic: event.target.checked })}
          />
          动态文本（支持 {'{变量}'} / {'{公式}'} 插值）
        </label>
        {block.dynamic && (
          <span className="pe-textbox-hint">例：得分 {'{score}'}，加倍后 {'{score * 2}'}</span>
        )}
      </div>
      {rendered && (
        <div className="pe-dynamic-output" data-dynamic-output="textbox">
          <span className="pe-dynamic-tag">动态输出</span>
          <span className="pe-dynamic-text">{rendered.text || '（空）'}</span>
          {rendered.errors.map((error) => <span key={error} className="formula-error">{error}</span>)}
        </div>
      )}
    </div>
  );
}
