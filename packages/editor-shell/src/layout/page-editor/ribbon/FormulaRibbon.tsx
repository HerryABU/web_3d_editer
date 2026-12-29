import type { ProjectDocument } from '@web3d/project-model';
import { FORMULA_PRESETS, SYMBOL_FORMULA_PRESETS } from '../../../app/formula-presets.ts';
import { collectProjectVariables, projectScope } from '../../../app/project-variables.ts';
import type { RibbonAddBlock } from './types.ts';

export interface FormulaRibbonProps {
  project: ProjectDocument;
  onAddBlock: RibbonAddBlock;
  onSetVariable: (name: string, value: number) => void;
}

/** 「公式」选项卡：公式模板一键插入 + 动态变量取值表（公式结果 / 状态机文本共用）。 */
export function FormulaRibbon(props: FormulaRibbonProps) {
  const names = collectProjectVariables(props.project.pages);
  const scope = projectScope(props.project);
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group ribbon-group-grow">
        <span className="ribbon-group-title">公式模板（自然书写，LaTeX 渲染）</span>
        <div className="ribbon-command-grid">
          {FORMULA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              className="ribbon-command"
              data-formula-preset={preset.id}
              title={`${preset.hint}：${preset.source}`}
              onClick={() => props.onAddBlock('formula', { source: preset.source, caption: preset.label })}
            >
              <span className="ribbon-command-icon">∑</span>
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="ribbon-group">
        <span className="ribbon-group-title">精确符号公式库（数学 · 物理 · 化学，{SYMBOL_FORMULA_PRESETS.length}）</span>
        <div className="ribbon-command-grid">
          {SYMBOL_FORMULA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              className="ribbon-command"
              data-symbol-formula={preset.id}
              title={`${preset.hint}\n精确表达式：${preset.symbolic}`}
              onClick={() => props.onAddBlock('formula', { source: preset.source, caption: preset.label })}
            >
              <span className="ribbon-command-icon">ƒ</span>
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="ribbon-group variables-group">
        <span className="ribbon-group-title">动态变量（实时预览 / 导出后也可调）</span>
        {names.length === 0 ? (
          <p className="ribbon-tip">插入公式、状态机文本或动态文本框后，这里会列出用到的变量。</p>
        ) : (
          <div className="ribbon-variable-list">
            {names.map((name) => (
              <label key={name} className={`ribbon-variable ${scope[name] === undefined ? 'missing' : ''}`}>
                <span>{name}</span>
                <input
                  type="number"
                  step="any"
                  data-variable={name}
                  placeholder="未赋值"
                  value={scope[name] === undefined ? '' : scope[name]}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (event.target.value !== '' && Number.isFinite(value)) props.onSetVariable(name, value);
                  }}
                />
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
