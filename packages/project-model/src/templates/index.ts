import type { PageDocument, ProjectMode } from '../types/index.ts';
import { demoPages } from './demo-pages.ts';
import { documentPages } from './document-pages.ts';
import { gamePages } from './game-pages.ts';
import { projectPages } from './project-pages.ts';
import { toSlidePages } from './slide-normalize.ts';

/** 各模式的默认页面（切换模式时按模式重建，统一 PPT 16:9 画布）。 */
export function createModePages(mode: ProjectMode): PageDocument[] {
  switch (mode) {
    case 'project':
      return toSlidePages(projectPages());
    case 'demo':
      return toSlidePages(demoPages());
    case 'game':
      return toSlidePages(gamePages());
    case 'document':
      return toSlidePages(documentPages());
  }
}

export * from './slide-normalize.ts';
export * from './blank-pages.ts';
export * from './catalog.ts';
export * from './project-pages.ts';
export * from './demo-pages.ts';
export * from './game-pages.ts';
export * from './document-pages.ts';
