import { BLOCK_CATALOG } from '@web3d/project-model';
import type { OfficeRibbonActions } from '../types.ts';

const ICONS: Record<string, string> = {
  textbox: 'T', shape: '▬', heading: 'H', paragraph: '¶', bullets: '•', callout: '!',
  stat: '#', button: '▶', formula: '∑', stateText: '⇄', scene3d: '3D',
};

/** 自动覆盖 BLOCK_CATALOG 全部块类型（目录新增时选项卡同步出现）。 */
export function InsertTab(props: { actions: OfficeRibbonActions }) {
  const { actions: a } = props;
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group">
        <span className="ribbon-group-title">3D 演示</span>
        <button className="ribbon-command accent big" data-insert-block="scene3d" onClick={() => a.onAddBlock('scene3d')}>
          <span className="ribbon-command-icon">3D</span>
          <span><strong>插入 3D 演示</strong><small>实时 WebGL 舞台</small></span>
        </button>
      </div>
      <div className="ribbon-group ribbon-group-grow">
        <span className="ribbon-group-title">全部页面块（{BLOCK_CATALOG.length} 类）</span>
        <div className="ribbon-command-grid">
          {BLOCK_CATALOG.map((entry) => (
            <button
              key={entry.type}
              className="ribbon-command"
              data-insert-block={entry.type}
              title={entry.summary}
              onClick={() => a.onAddBlock(entry.type)}
            >
              <span className="ribbon-command-icon">{ICONS[entry.type] ?? '▪'}</span>
              <span>{entry.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
