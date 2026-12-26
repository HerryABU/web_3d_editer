import type { BlockType, TextBlock } from '@web3d/project-model';

/** 在活动块之后插入新块；patch 用于公式模板等预设内容。 */
export type RibbonAddBlock = (type: BlockType, patch?: Partial<TextBlock>) => void;
