import type { SceneDocument, ViewportEngine } from '@web3d/scene-model';
import type { ProjectDocument, ProjectMode, UiFramework } from '../types/index.ts';
import { blankPages } from '../templates/index.ts';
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

function sanitizeVariables(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [name, value] of Object.entries(raw as Record<string, unknown>)) {
    if (name.trim() && typeof value === 'number' && Number.isFinite(value)) out[name] = value;
  }
  return Object.keys(out).length ? out : undefined;
}

/** 兼容加载：既接受新项目文件，也接受旧版场景文件（自动包进项目模式）。 */
export function coerceProject(
  raw: unknown,
  fallback: { framework?: UiFramework; engine?: ViewportEngine } = {},
): ProjectDocument | null {
  if (isProjectDocument(raw)) {
    const pages = raw.pages.length > 0 ? raw.pages : blankPages(raw.mode);
    const { variables: _rawVariables, entryPageId: _rawEntry, ...rest } = raw;
    const variables = sanitizeVariables(_rawVariables);
    const entryPageId = typeof _rawEntry === 'string' && pages.some((page) => page.id === _rawEntry && page.kind === 'level')
      ? _rawEntry : undefined;
    return {
      ...rest, pages,
      ...(variables ? { variables } : {}),
      ...(entryPageId ? { entryPageId } : {}),
    };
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
