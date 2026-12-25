import type { SceneDocument, ViewportEngine } from '@web3d/scene-model';
import type { ProjectDocument, ProjectMode, UiFramework } from '../types/index.ts';
import { createModePages } from '../templates/index.ts';
import { createProject } from './mutations.ts';

const MODES: ProjectMode[] = ['project', 'demo', 'game', 'document'];
const FRAMEWORKS: UiFramework[] = ['react', 'vue'];

export function isProjectDocument(value: unknown): value is ProjectDocument {
  if (!value || typeof value !== 'object') return false;
  const doc = value as Partial<ProjectDocument>;
  return doc.schemaVersion === 1
    && typeof doc.name === 'string'
    && MODES.includes(doc.mode as ProjectMode)
    && FRAMEWORKS.includes(doc.framework as UiFramework)
    && Array.isArray(doc.pages)
    && !!doc.scene
    && typeof doc.scene === 'object';
}

export function isSceneDocument(value: unknown): value is SceneDocument {
  if (!value || typeof value !== 'object') return false;
  const doc = value as Partial<SceneDocument>;
  return doc.schemaVersion === 2 && !!doc.entities && Array.isArray(doc.rootIds) && typeof doc.engine === 'string';
}

/** 兼容加载：既接受新项目文件，也接受旧版场景文件（自动包进项目模式）。 */
export function coerceProject(
  raw: unknown,
  fallback: { framework?: UiFramework; engine?: ViewportEngine } = {},
): ProjectDocument | null {
  if (isProjectDocument(raw)) {
    const pages = raw.pages.length > 0 ? raw.pages : createModePages(raw.mode);
    return { ...raw, pages };
  }
  if (isSceneDocument(raw)) {
    return createProject({
      mode: 'project',
      framework: fallback.framework || 'react',
      engine: fallback.engine || raw.engine,
      scene: raw,
      name: raw.name || 'web3d-project',
    });
  }
  return null;
}
