import type { PageDocument, ProjectMode } from '../types/index.ts';
import { demoPages } from './demo-pages.ts';
import { documentPages } from './document-pages.ts';
import { gamePages } from './game-pages.ts';
import { projectPages } from './project-pages.ts';

/** 各模式的默认页面（切换模式时按模式重建）。 */
export function createModePages(mode: ProjectMode): PageDocument[] {
  switch (mode) {
    case 'project':
      return projectPages();
    case 'demo':
      return demoPages();
    case 'game':
      return gamePages();
    case 'document':
      return documentPages();
  }
}

export * from './blank-pages.ts';
export * from './catalog.ts';
export * from './project-pages.ts';
export * from './demo-pages.ts';
export * from './game-pages.ts';
export * from './document-pages.ts';
