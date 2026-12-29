import { FORMULA_PRESETS, SYMBOL_FORMULA_PRESETS } from '../../../app/formula-presets.ts';
import { collectProjectVariables, projectScope } from '../../../app/project-variables.ts';
import type { OfficeRibbonActions } from '../types.ts';

export function FormulaTab(props: { actions: OfficeRibbonActions }) {
  const { actions: a } = props;
  const names = collectProjectVariables(a.project.pages);
  const scope = projectScope(a.project);
  const runSymbol = (command: string) => {
    a.onRunMotion(command);
    a.onOpenDrawer('console');
  };
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group">
        <span className="ribbon-group-title">公式模板（自然书写 → LaTeX）</span>
        <div className="ribbon-command-grid">
          {FORMULA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              className="ribbon-command"
              data-formula-preset={preset.id}
              title={`${preset.hint}：${preset.source}`}
              onClick={() => a.onAddBlock('formula', { source: preset.source, caption: preset.label })}
            >
              <span className="ribbon-command-icon">∑</span>
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="ribbon-group ribbon-group-grow">
        <span className="ribbon-group-title">精确符号公式库（数学 · 物理 · 化学，{SYMBOL_FORMULA_PRESETS.length}）</span>
        <div className="ribbon-command-grid">
          {SYMBOL_FORMULA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              className="ribbon-command"
              data-symbol-formula={preset.id}
              title={`${preset.hint}\n精确表达式：${preset.symbolic}`}
              onClick={() => a.onAddBlock('formula', { source: preset.source, caption: preset.label })}
            >
              <span className="ribbon-command-icon">ƒ</span>
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
        <div className="ribbon-command-row">
          <button className="ribbon-command" data-symbol-command="formulas" onClick={() => runSymbol('/formulas')}>列出公式库</button>
          <button className="ribbon-command" data-symbol-command="solve" onClick={() => runSymbol('/solve x^2-5*x+6=0 for x')}>精确求解示例</button>
          <button className="ribbon-command" data-symbol-command="kernel" onClick={() => runSymbol('/kernel x^2+2*x+1')}>C++/Rust/Node 内核</button>
        </div>
      </div>
      <div className="ribbon-group variables-group">
        <span className="ribbon-group-title">动态变量</span>
        {names.length === 0 ? (
          <p className="ribbon-tip">插入公式或状态机文本后，这里会出现变量取值。</p>
        ) : (
          <div className="ribbon-variable-list">
            {names.map((name) => (
              <label key={name} className="ribbon-variable">
                <span>{name}</span>
                <input
                  type="number" step="any" data-variable={name}
                  value={scope[name] === undefined ? '' : scope[name]}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    if (e.target.value !== '' && Number.isFinite(value)) a.onSetVariable(name, value);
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
