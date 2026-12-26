import type { TextBlock } from './blocks.ts';
import type { PageCanvas } from './canvas.ts';
import type { ProjectMode } from './mode.ts';

export type PageKind = 'slide' | 'doc' | 'demo' | 'level';
export type GameGoal = 'collect' | 'reach' | 'survive';

export interface GameLevelConfig {
  /** collect: 收集全部目标；reach: 依次抵达信标；survive: 在危险中存活 targetCount 秒 */
  goal: GameGoal;
  /** 目标数量（survive 时为存活秒数） */
  targetCount: number;
  /** 倒计时秒数，0 表示不限时 */
  timeLimit: number;
  /** 可活动范围半径 */
  spawnRadius: number;
  /** 玩家移动速度（单位/秒） */
  playerSpeed: number;
  /** 通关奖励说明 */
  reward: string;
}

export interface PageDocument {
  id: string;
  title: string;
  subtitle: string;
  kind: PageKind;
  blocks: TextBlock[];
  /** 16:9 自由画布（空白页默认 free）；省略时沿用文档流排版 */
  canvas?: PageCanvas;
  level?: GameLevelConfig;
}

export interface PageKindDescriptor {
  kind: PageKind;
  label: string;
  summary: string;
}

export const PAGE_KIND_CATALOG: PageKindDescriptor[] = [
  { kind: 'slide', label: '幻灯片', summary: '单页演示（PPT 风格）' },
  { kind: 'doc', label: '文档页', summary: '连续阅读的文档章节（Word 风格）' },
  { kind: 'demo', label: '演示页', summary: '3D 场景叠加的单页小演示' },
  { kind: 'level', label: '关卡', summary: '可游玩的交互关卡' },
];

export function pageKindForMode(mode: ProjectMode): PageKind {
  switch (mode) {
    case 'game':
      return 'level';
    case 'demo':
      return 'demo';
    case 'document':
      return 'slide';
    case 'project':
      return 'doc';
  }
}

export const GAME_GOAL_LABELS: Record<GameGoal, string> = {
  collect: '收集能量',
  reach: '抵达信标',
  survive: '限时生存',
};

export function describeLevelGoal(level: GameLevelConfig): string {
  if (level.goal === 'collect') return `收集 ${level.targetCount} 个能量核心`;
  if (level.goal === 'reach') return `依次抵达 ${level.targetCount} 座信标`;
  return `在危险体中存活 ${level.targetCount} 秒`;
}

export function defaultLevelConfig(index = 0): GameLevelConfig {
  return {
    goal: 'collect',
    targetCount: 4 + index * 2,
    timeLimit: 60,
    spawnRadius: 9,
    playerSpeed: 6,
    reward: '解锁下一关卡',
  };
}
