import { getTemplateLookup } from '@web3d/codegen-templates';
import { templatesForEngine } from '@web3d/graph-model';
import type { OfficeRibbonActions } from '../types.ts';

export function BlueprintTab(props: { actions: OfficeRibbonActions }) {
  const { actions: a } = props;
  const lookup = getTemplateLookup(a.project.scene.engine);
  const templates = templatesForEngine(lookup, a.project.scene.engine);
  const blueprints = Object.entries(a.project.scene.blueprints);
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group ribbon-group-grow">
        <span className="ribbon-group-title">行为蓝图（{blueprints.length} 个 · 节点模板 {templates.length} 类）</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command accent" data-create-blueprint onClick={a.onCreateBlueprint}>+ 新建蓝图</button>
          <button className="ribbon-command" data-open-blueprints onClick={() => a.onOpenDrawer('blueprints')}>打开蓝图编辑器 →</button>
          {blueprints.map(([id, graph]) => (
            <button key={id} className="ribbon-command" data-blueprint-id={id} onClick={() => { a.onSelectBlueprint(id); a.onOpenDrawer('blueprints'); }}>
              ⚙ {graph.name || id}（{graph.nodes.length} 节点）
            </button>
          ))}
        </div>
        <p className="ribbon-tip">蓝图支持节点添加 / 连线 / 分组 / 属性配置，并编译进 Three.js 或 Babylon.js 场景代码。</p>
      </div>
      <div className="ribbon-group">
        <span className="ribbon-group-title">节点类型</span>
        <div className="ribbon-command-grid">
          {templates.slice(0, 12).map((item) => (
            <span key={item.id} className="ribbon-node-chip" title={item.category}>{item.labelKey}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
