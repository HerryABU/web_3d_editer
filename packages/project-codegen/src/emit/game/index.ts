import type { ViewportEngine } from '@web3d/scene-model';
import type { ProjectFile } from '../../types.ts';
import { gameCoreFile } from './core-file.ts';
import { gameEntryFile } from './entry-file.ts';
import { runtimeBabylonFile } from './runtime-babylon.ts';
import { runtimeThreeFile } from './runtime-three.ts';

/** 生成游戏运行时文件：框架无关核心 + 所选引擎的渲染适配。 */
export function emitGameRuntime(engine: ViewportEngine): ProjectFile[] {
  return [
    { path: 'src/game/core.ts', content: gameCoreFile() },
    { path: 'src/game/runtime.ts', content: engine === 'threejs' ? runtimeThreeFile() : runtimeBabylonFile() },
  ];
}

/** 游戏入口定义文件（必须已定义入口关卡）。 */
export function emitGameEntry(project: import('@web3d/project-model').ProjectDocument): ProjectFile[] {
  return [{ path: 'src/game/entry.ts', content: gameEntryFile(project) }];
}
