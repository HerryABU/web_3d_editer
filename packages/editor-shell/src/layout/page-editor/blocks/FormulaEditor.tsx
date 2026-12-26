import { useLayoutEffect, useMemo, useRef } from 'react';
import { analyzeFormula, applyFormulaKey, type FormulaKey } from '@web3d/formula-core';
import type { FormulaBlock } from '@web3d/project-model';
import { FormulaKeypad } from './FormulaKeypad.tsx';
import { FormulaPreview } from './FormulaPreview.tsx';

export interface FormulaEditorProps {
  block: FormulaBlock;
  scope: Record<string, number | undefined>;
  onChange: (patch: Partial<FormulaBlock>) => void;
}

/** 公式块编辑器：自然书写输入 + 卡西欧键盘 + LaTeX 实时预览 + 动态结果输出。 */
export function FormulaEditor(props: FormulaEditorProps) {
  const { block, scope } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const analysis = useMemo(() => analyzeFormula(block.source, scope, block.precision), [block.source, scope, block.precision]);

  useLayoutEffect(() => {
    if (pendingCaret.current === null) return;
    const el = inputRef.current;
    if (el) {
      const caret = Math.max(0, Math.min(el.value.length, pendingCaret.current));
      el.focus();
      el.setSelectionRange(caret, caret);
    }
    pendingCaret.current = null;
  }, [block.source]);

  const handleKey = (key: FormulaKey) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? block.source.length;
    const end = el?.selectionEnd ?? start;
    const next = applyFormulaKey(block.source, start, end, key);
    pendingCaret.current = next.caret;
    props.onChange({ source: next.text });
  };

  return (
    <div className="pe-formula-editor">
      <div className="pe-formula-row">
        <input
          ref={inputRef}
          className="pe-formula-input"
          value={block.source}
          placeholder="自然书写公式，例如 √(9) + log(100) + 2/3"
          aria-label="公式（自然书写）"
          spellCheck={false}
          onChange={(event) => props.onChange({ source: event.target.value })}
        />
        <label className="pe-inline-check" title="在公式后显示计算结果">
          <input
            type="checkbox"
            checked={block.showValue}
            onChange={(event) => props.onChange({ showValue: event.target.checked })}
          />
          显示结果
        </label>
        <label className="pe-inline-number" title="结果保留的小数位数">
          精度
          <input
            type="number"
            min={0}
            max={10}
            value={block.precision}
            onChange={(event) => props.onChange({ precision: Math.max(0, Math.min(10, Number(event.target.value) || 0)) })}
          />
        </label>
      </div>
      <div className="pe-formula-preview-card">
        <FormulaPreview source={block.source} scope={scope} precision={block.precision} showValue={block.showValue} />
        {analysis.variables.length > 0 && (
          <div className="pe-formula-vars">
            {analysis.variables.map((name) => (
              <span key={name} className={`pe-formula-var ${scope[name] === undefined ? 'missing' : ''}`}>
                {name} = {scope[name] === undefined ? '?' : scope[name]}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="pe-formula-meta">
        <input
          value={block.caption}
          placeholder="公式说明（可选），例如：勾股定理"
          aria-label="公式说明"
          onChange={(event) => props.onChange({ caption: event.target.value })}
        />
        <span className="pe-formula-tip">支持 √ log ln sin cos π × ÷ ^ 与隐式乘法；在「公式」选项卡里修改变量值</span>
      </div>
      <FormulaKeypad onKey={handleKey} />
    </div>
  );
}
