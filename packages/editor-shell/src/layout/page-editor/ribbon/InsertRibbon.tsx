import type { BlockType } from '@web3d/project-model';
import { INSERT_3D_ACTION, insertRibbonGroups } from './insert-groups.ts';
import type { RibbonAddBlock } from './types.ts';

const BLOCK_ICON: Record<BlockType, string> = {
  textbox: 'T',
  shape: '▬',
  heading: 'H',
  paragraph: '¶',
  bullets: '•',
  callout: '!',
  stat: '#',
  button: '▶', dropdown: '▾', input: '⌨', checkbox: '☑', slider: '◂▸',
  formula: '∑',
  stateText: '⇄',
  scene3d: '3D',
  dialog: '▣', tabs: '▤', accordion: '☰', table: '⊞', radio: '◉', textarea: '≡',
  progress: '▰', alert: '⚠', card: '▢', badge: '◈', tooltip: 'ⓘ', image: '▧',
};

export interface InsertRibbonProps {
  onAddBlock: RibbonAddBlock;
}

/** 「插入」选项卡：像 PPT 一样先给醒目的大按钮「插入 3D 演示」，再按用途分组插入文本 / 公式 / 状态机文本块。 */
export function InsertRibbon(props: InsertRibbonProps) {
  const groups = insertRibbonGroups();
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group">
        <span className="ribbon-group-title">3D 演示</span>
        <button
          className="ribbon-command accent big ribbon-insert-3d"
          data-insert-block={INSERT_3D_ACTION.type}
          title={INSERT_3D_ACTION.hint}
          onClick={() => props.onAddBlock(INSERT_3D_ACTION.type)}
        >
          <span className="ribbon-command-icon">{INSERT_3D_ACTION.icon}</span>
          <span className="ribbon-command-text">
            <strong>{INSERT_3D_ACTION.label}</strong>
            <small>内嵌实时舞台 · 可旋转缩放</small>
          </span>
        </button>
      </div>
      {groups.map((group) => (
        <div key={group.id} className="ribbon-group ribbon-group-grow">
          <span className="ribbon-group-title">{group.title}</span>
          <div className="ribbon-command-grid">
            {group.entries.map((entry) => (
              <button
                key={entry.type}
                className="ribbon-command"
                data-insert-block={entry.type}
                title={entry.summary}
                onClick={() => props.onAddBlock(entry.type)}
              >
                <span className="ribbon-command-icon">{BLOCK_ICON[entry.type]}</span>
                <span>{entry.label}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="ribbon-group ribbon-tip-group">
        <span className="ribbon-group-title">空白页起步</span>
        <p className="ribbon-tip">先创建空白页面，像 PPT 一样放文本框与图形条；3D 模型与运动是后面再插入的「3D 演示」块，可插入多块、调整高度或聚焦到某个对象。</p>
      </div>
    </div>
  );
}
