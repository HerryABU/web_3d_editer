import { BLOCK_CATALOG, type BlockType } from '@web3d/project-model';
import type { RibbonAddBlock } from './types.ts';

const BLOCK_ICON: Record<BlockType, string> = {
  textbox: 'T',
  heading: 'H',
  paragraph: '¶',
  bullets: '•',
  callout: '!',
  stat: '#',
  button: '▶',
  formula: '∑',
  stateText: '⇄',
  scene3d: '3D',
};

export interface InsertRibbonProps {
  onAddBlock: RibbonAddBlock;
}

/** 「插入」选项卡：像 PPT 一样按块插入文本、公式、状态机文本与 3D 演示。 */
export function InsertRibbon(props: InsertRibbonProps) {
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group ribbon-group-grow">
        <span className="ribbon-group-title">插入内容块</span>
        <div className="ribbon-command-grid">
          {BLOCK_CATALOG.map((entry) => (
            <button
              key={entry.type}
              className={`ribbon-command ${entry.type === 'scene3d' ? 'accent' : ''}`}
              data-insert-block={entry.type}
              title={entry.summary}
              onClick={() => props.onAddBlock(entry.type)}
            >
              <span className="ribbon-command-icon">{BLOCK_ICON[entry.type]}</span>
              <span>{entry.type === 'scene3d' ? '插入 3D 演示' : entry.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="ribbon-group ribbon-tip-group">
        <span className="ribbon-group-title">空白页起步</span>
        <p className="ribbon-tip">新页面默认是空白页。页面里的 3D 内容就是一块「3D 演示」舞台，可随时插入多块、调整高度或聚焦到某个对象。</p>
      </div>
    </div>
  );
}
