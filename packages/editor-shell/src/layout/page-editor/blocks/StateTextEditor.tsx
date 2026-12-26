import { useMemo } from 'react';
import { evaluateNamedStateText } from '@web3d/formula-core';
import type { StateTextBlock, StateTextCase } from '@web3d/project-model';

let stateCounter = 0;
function nextCaseId(): string {
  stateCounter += 1;
  return `s_${Date.now().toString(36)}${stateCounter.toString(36)}`;
}

export interface StateTextEditorProps {
  block: StateTextBlock;
  scope: Record<string, number | undefined>;
  onChange: (patch: Partial<StateTextBlock>) => void;
}

/**
 * 文本状态机编辑器：每个状态 = 条件 + 输出文本（支持 {变量}/{公式} 插值）。
 * 按顺序匹配第一个成立的条件，没有条件的状态作为默认回退。
 */
export function StateTextEditor(props: StateTextEditorProps) {
  const { block, scope } = props;
  const result = useMemo(() => evaluateNamedStateText(block.states, scope), [block.states, scope]);

  const updateCase = (index: number, patch: Partial<StateTextCase>) => {
    props.onChange({ states: block.states.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
  };
  const addCase = () => {
    props.onChange({
      states: [...block.states, { id: nextCaseId(), label: `状态 ${block.states.length + 1}`, when: '', text: '输出文本 {score}' }],
    });
  };
  const removeCase = (index: number) => {
    if (block.states.length <= 1) return;
    props.onChange({ states: block.states.filter((_, i) => i !== index) });
  };
  const moveCase = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= block.states.length) return;
    const states = [...block.states];
    [states[index], states[target]] = [states[target], states[index]];
    props.onChange({ states });
  };

  return (
    <div className="pe-state-editor">
      <div className="pe-state-list">
        {block.states.map((state, index) => (
          <div key={state.id} className={`pe-state-row ${result.index === index ? 'matched' : ''}`}>
            <div className="pe-state-row-head">
              <span className="pe-state-index">{index + 1}</span>
              <input
                className="pe-state-label"
                value={state.label}
                placeholder="状态名，例如 达标"
                aria-label="状态名"
                onChange={(event) => updateCase(index, { label: event.target.value })}
              />
              <input
                className="pe-state-condition"
                value={state.when}
                placeholder="条件（留空 = 默认），例如 score >= 60"
                aria-label="状态条件"
                spellCheck={false}
                onChange={(event) => updateCase(index, { when: event.target.value })}
              />
              <button className="row-action" title="上移" disabled={index === 0} onClick={(event) => { event.stopPropagation(); moveCase(index, -1); }}>↑</button>
              <button className="row-action" title="下移" disabled={index === block.states.length - 1} onClick={(event) => { event.stopPropagation(); moveCase(index, 1); }}>↓</button>
              <button className="row-action danger" title="删除状态" disabled={block.states.length <= 1} onClick={(event) => { event.stopPropagation(); removeCase(index); }}>×</button>
            </div>
            <input
              className="pe-state-text"
              value={state.text}
              placeholder="输出文本，可用 {变量} 或 {公式} 插值"
              aria-label="状态输出文本"
              onChange={(event) => updateCase(index, { text: event.target.value })}
            />
          </div>
        ))}
      </div>
      <div className="pe-state-footer">
        <button type="button" className="chip-button" onClick={(event) => { event.stopPropagation(); addCase(); }}>+ 添加状态</button>
        <div className="pe-dynamic-output" data-dynamic-output="state">
          <span className="pe-dynamic-tag">当前输出{result.index >= 0 && result.label ? ` · ${result.label}` : ''}</span>
          <span className="pe-dynamic-text">{result.text || '（空）'}</span>
          {result.errors.map((error, index) => <span key={index} className="formula-error">{error}</span>)}
        </div>
      </div>
    </div>
  );
}
