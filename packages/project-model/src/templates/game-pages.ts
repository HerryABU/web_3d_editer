import type { GameLevelConfig, PageDocument } from '../types/index.ts';

interface LevelSeed {
  id: string;
  title: string;
  subtitle: string;
  level: GameLevelConfig;
  brief: string;
  tips: string[];
}

/** 游戏模式：多关卡页面（UE 语：关卡 = Level），每关有目标、时限、节奏参数与奖励。 */
export const GAME_LEVEL_SEEDS: LevelSeed[] = [
  {
    id: 'p_level_1',
    title: 'LEVEL 01 · 收集能量',
    subtitle: '收集散落在场地中的全部能量核心',
    level: {
      goal: 'collect',
      targetCount: 6,
      timeLimit: 60,
      spawnRadius: 9,
      playerSpeed: 6,
      reward: '解锁第二阶段',
    },
    brief: '欢迎进入训练场。操控你的立方体收集全部能量核心，熟悉移动与视角节奏。',
    tips: ['WASD / 方向键移动', '靠近能量核心即可收集', '在 60 秒内完成收集'],
  },
  {
    id: 'p_level_2',
    title: 'LEVEL 02 · 抵达信标',
    subtitle: '依次抵达三座发光信标',
    level: {
      goal: 'reach',
      targetCount: 3,
      timeLimit: 0,
      spawnRadius: 10,
      playerSpeed: 7,
      reward: '解锁最终挑战',
    },
    brief: '信标会按顺序点亮。规划路线，依次进入当前激活的信标完成校验。',
    tips: ['只有当前激活的信标会计数', '不限时，但顺序不可跳过', '移动速度提升至 7'],
  },
  {
    id: 'p_level_3',
    title: 'LEVEL 03 · 限时生存',
    subtitle: '躲避巡逻的红色危险体并坚持 30 秒',
    level: {
      goal: 'survive',
      targetCount: 30,
      timeLimit: 30,
      spawnRadius: 11,
      playerSpeed: 8,
      reward: '任务完成',
    },
    brief: '最终挑战：红色危险体在场地中巡逻，被撞到即失败。保持移动，活到最后。',
    tips: ['危险体碰撞即失败', '存活时间达到目标即通关', '移动速度提升至 8'],
  },
];

export function gamePages(): PageDocument[] {
  return GAME_LEVEL_SEEDS.map((seed) => ({
    id: seed.id,
    title: seed.title,
    subtitle: seed.subtitle,
    kind: 'level',
    level: { ...seed.level },
    blocks: [
      { id: `${seed.id}_brief`, type: 'paragraph', text: seed.brief },
      { id: `${seed.id}_tips`, type: 'bullets', items: [...seed.tips] },
      { id: `${seed.id}_reward`, type: 'callout', text: `通关奖励：${seed.level.reward}`, tone: 'success' },
    ],
  }));
}
