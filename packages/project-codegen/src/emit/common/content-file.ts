import { modeDescriptor, type ProjectDocument } from '@web3d/project-model';
import type { ProjectFile } from '../../types.ts';
import { tsLiteral } from './text.ts';
import { exportPages, exportVariables } from './formula-export.ts';

/** 生成 src/content.ts：所有动态文本与关卡配置的唯一数据源。 */
export function contentFile(project: ProjectDocument, slug: string): ProjectFile {
  const meta = {
    name: project.name,
    slug,
    mode: project.mode,
    modeLabel: modeDescriptor(project.mode).label,
    framework: project.framework,
    engine: project.scene.engine,
    pageCount: project.pages.length,
  };
  const content = `// 由 WEB 3D STUDIO 自动生成：动态文本内容与关卡配置（可在编辑器中修改后重新导出）。
// 修改本文件后执行 npm run dev 预览，npm run build 构建静态站点。

export type BlockTone = 'info' | 'success' | 'warn';
export type ButtonAction = 'next' | 'prev' | 'restart' | 'jump';

export interface HeadingBlock { id: string; type: 'heading'; text: string; level: 1 | 2 | 3; }
export interface ParagraphBlock { id: string; type: 'paragraph'; text: string; }
export interface TextboxBlock { id: string; type: 'textbox'; title: string; text: string; dynamic: boolean; }
export type ShapeKind = 'bar' | 'pill' | 'outline' | 'line' | 'banner';
export type ShapeTone = 'accent' | 'info' | 'success' | 'warn' | 'neutral' | 'dark';
export type ShapeAlign = 'left' | 'center' | 'right';
export interface ShapeBlock { id: string; type: 'shape'; shape: ShapeKind; tone: ShapeTone; label: string; width: number; height: number; align: ShapeAlign; }
export interface BulletsBlock { id: string; type: 'bullets'; items: string[]; }
export interface CalloutBlock { id: string; type: 'callout'; text: string; tone: BlockTone; }
export interface StatBlock { id: string; type: 'stat'; label: string; value: string; }
export interface ButtonBlock { id: string; type: 'button'; label: string; action: ButtonAction; targetPageId?: string; }
export interface FormulaBlock { id: string; type: 'formula'; source: string; latex: string; caption: string; precision: number; showValue: boolean; }
export interface StateTextCase { id: string; label: string; when: string; text: string; }
export interface StateTextBlock { id: string; type: 'stateText'; states: StateTextCase[]; }
export interface Scene3dBlock { id: string; type: 'scene3d'; title: string; caption: string; height: number; focusEntityId?: string; }

export type TextBlock = HeadingBlock | ParagraphBlock | TextboxBlock | ShapeBlock | BulletsBlock | CalloutBlock | StatBlock | ButtonBlock | FormulaBlock | StateTextBlock | Scene3dBlock;
export type PageKind = 'slide' | 'doc' | 'demo' | 'level';
export type GameGoal = 'collect' | 'reach' | 'survive';

export interface GameLevelConfig {
  goal: GameGoal;
  targetCount: number;
  timeLimit: number;
  spawnRadius: number;
  playerSpeed: number;
  reward: string;
}

export interface PageDocument {
  id: string;
  title: string;
  subtitle: string;
  kind: PageKind;
  blocks: TextBlock[];
  level?: GameLevelConfig;
}

export const GOAL_LABEL: Record<GameGoal, string> = { collect: '收集', reach: '抵达', survive: '生存' };

export function goalText(level: GameLevelConfig): string {
  if (level.goal === 'collect') return '收集 ' + level.targetCount + ' 个能量核心';
  if (level.goal === 'reach') return '依次抵达 ' + level.targetCount + ' 座信标';
  return '在危险体中存活 ' + level.targetCount + ' 秒';
}

export const PROJECT = ${tsLiteral(meta)} as const;

export const VARIABLES: Record<string, number> = ${tsLiteral(exportVariables(project))};

export const PAGES: PageDocument[] = ${tsLiteral(exportPages(project.pages))};
`;
  return { path: 'src/content.ts', content };
}
