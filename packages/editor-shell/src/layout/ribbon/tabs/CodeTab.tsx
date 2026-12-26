import type { OfficeRibbonActions } from '../types.ts';

/** 「源码与编译」选项卡：明确区分纯原始代码与 Vite 编译后产物。 */
export function CodeTab(props: { actions: OfficeRibbonActions }) {
  const a = props.actions;
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group ribbon-group-grow">
        <span className="ribbon-group-title">原始代码 ↔ Vite 编译后（两者独立保存 / 下载）</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command accent" data-open-code onClick={() => a.onOpenDrawer('code')}>打开双栏代码视图 →</button>
          <button className="ribbon-command" onClick={() => a.onOpenDrawer('console')}>代码生成日志</button>
          <span className="ribbon-tip">左侧编辑纯原始代码（React / Vue 文件，随 .web3d.json 保存）；右侧调用内嵌 Node.js + Vite 编译并预览 / 下载 dist 产物。</span>
        </div>
      </div>
    </div>
  );
}
