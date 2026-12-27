import { buildOfficeCommandCatalog } from '../catalog.ts';
import type { OfficeRibbonActions } from '../types.ts';

export function AstTab(props: { actions: OfficeRibbonActions }) {
  const a = props.actions;
  const catalog = buildOfficeCommandCatalog();
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group">
        <span className="ribbon-group-title">第三方 HTML / DOM 导入</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command" data-open-ast onClick={() => a.onOpenDrawer('ast')}>打开 AST 编辑器（导入 / 目录 / URL / DOM）</button>
          <button className="ribbon-command" data-load onClick={a.onLoad}>打开 .json / .ggb</button>
          <button className="ribbon-command" data-open-code onClick={() => a.onOpenDrawer('code')}>源码与编译视图</button>
        </div>
      </div>
      <div className="ribbon-group ribbon-group-grow">
        <span className="ribbon-group-title">AST 内核能力</span>
        <div className="ribbon-group-row">
          {catalog.integrations.filter((line) => line.includes('AST') || line.includes('Rust') || line.includes('Vite')).map((line) => (
            <span className="ribbon-hint-chip" key={line}>{line}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
