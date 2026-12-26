import type { FrameworkEmitContext, ProjectFile } from '../../types.ts';
import { buildStyles } from '../common/styles.ts';
import { DYNAMIC_RUNTIME_SOURCE } from '../dynamic/index.ts';
import { reactDocumentAppFile } from './react/app-document.ts';
import { reactDemoAppFile } from './react/app-demo.ts';
import { reactGameFiles } from './react/app-game.ts';
import { reactProjectAppFile } from './react/app-project.ts';
import { reactBlockViewFile, reactMainFile } from './react/entries.ts';
import { vueDocumentAppFile } from './vue/app-document.ts';
import { vueDemoAppFile } from './vue/app-demo.ts';
import { vueGameFiles } from './vue/app-game.ts';
import { vueProjectAppFile } from './vue/app-project.ts';
import { vueBlockViewFile, vueMainFile } from './vue/entries.ts';

function reactAppFile(mode: FrameworkEmitContext['mode']): string {
  if (mode === 'project') return reactProjectAppFile();
  if (mode === 'demo') return reactDemoAppFile();
  if (mode === 'document') return reactDocumentAppFile();
  throw new Error(`Unsupported React app mode: ${mode}`);
}

function vueAppFile(mode: FrameworkEmitContext['mode']): string {
  if (mode === 'project') return vueProjectAppFile();
  if (mode === 'demo') return vueDemoAppFile();
  if (mode === 'document') return vueDocumentAppFile();
  throw new Error(`Unsupported Vue app mode: ${mode}`);
}

/** 按所选框架（React / Vue）生成应用层文件；游戏模式额外生成 GameStage 与关卡界面。 */
export function emitFrameworkFiles(ctx: FrameworkEmitContext): ProjectFile[] {
  const files: ProjectFile[] = [];
  if (ctx.framework === 'react') {
    files.push({ path: 'src/main.tsx', content: reactMainFile(ctx.useScene) });
    if (ctx.mode === 'game') {
      files.push(...reactGameFiles());
    } else {
      files.push({ path: 'src/App.tsx', content: reactAppFile(ctx.mode) });
      files.push({ path: 'src/blocks/BlockView.tsx', content: reactBlockViewFile() });
    }
  } else {
    files.push({ path: 'src/main.ts', content: vueMainFile(ctx.useScene) });
    if (ctx.mode === 'game') {
      files.push(...vueGameFiles());
    } else {
      files.push({ path: 'src/App.vue', content: vueAppFile(ctx.mode) });
      files.push({ path: 'src/blocks/BlockView.vue', content: vueBlockViewFile() });
    }
  }
  if (ctx.mode !== 'game') files.push({ path: 'src/dynamic.ts', content: DYNAMIC_RUNTIME_SOURCE });
  files.push({ path: 'src/styles.css', content: buildStyles(ctx.mode) });
  return files;
}
