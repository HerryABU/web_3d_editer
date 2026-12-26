import { resolveEntryPageId, type ProjectDocument } from '@web3d/project-model';

/**
 * 游戏入口定义文件：游戏模式必须先定义入口关卡，导出时生成 src/game/entry.ts，
 * 与 content.ts / core.ts / runtime.ts / GameStage 等一起构成多文件项目。
 */
export function gameEntryFile(project: ProjectDocument): string {
  const entryId = resolveEntryPageId(project);
  if (!entryId) throw new Error('游戏模式需要先定义入口关卡：请在页面设计里把某一关设为「游戏入口」');
  const levels = project.pages.filter((page) => page.kind === 'level' && page.level);
  const entryIndex = Math.max(0, levels.findIndex((page) => page.id === entryId));
  return `// 由 WEB 3D STUDIO 生成：游戏入口定义（游戏模式需先定义入口关卡）。
// 修改入口：回到编辑器的页面设计，把另一关设为「游戏入口」后重新导出。
import { PAGES } from '../content';

const LEVELS = PAGES.filter((page) => page.kind === 'level' && page.level);

/** 入口关卡页面 id（编辑器里定义的「游戏入口」） */
export const ENTRY_PAGE_ID = ${JSON.stringify(entryId)};

/** 入口关卡在关卡列表中的下标（0 起） */
export const ENTRY_LEVEL_INDEX = ${entryIndex};

/** 入口关卡页面（供关卡选择界面与运行时直接使用） */
export const ENTRY_PAGE = LEVELS[ENTRY_LEVEL_INDEX] || LEVELS[0];
`;
}
