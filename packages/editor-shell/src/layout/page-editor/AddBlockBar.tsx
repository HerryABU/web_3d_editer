import { BLOCK_CATALOG, type BlockType } from '@web3d/project-model';

export interface AddBlockBarProps {
  onAdd: (type: BlockType) => void;
}

/** 文本块添加工具条：标题 / 段落 / 要点列表 / 提示框 / 数据卡 / 按钮。 */
export function AddBlockBar({ onAdd }: AddBlockBarProps) {
  return (
    <div className="pe-add-bar block-add-row">
      {BLOCK_CATALOG.map((entry) => (
        <button
          key={entry.type}
          className="chip-button"
          title={entry.summary}
          onClick={() => onAdd(entry.type)}
        >
          + {entry.label}
        </button>
      ))}
    </div>
  );
}
