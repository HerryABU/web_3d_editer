import type { SceneDocument, ViewportEngine } from '@web3d/scene-model';
import type { OutputMode, ProjectDocument, ProjectMode, ProjectScript, SourceFile, UiFramework } from '../types/index.ts';
import { defaultBlockFrame, FREE_SLIDE_CANVAS, SCRIPT_EVENTS, SCRIPT_LANGUAGES, SCRIPT_ORIGINS, sanitizeBlockFrame, sanitizePageCanvas } from '../types/index.ts';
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

const MAX_SCRIPT_CODE = 200_000;

function sanitizeScripts(raw: unknown): ProjectScript[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ProjectScript[] = [];
  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    if (typeof entry.code !== 'string' || typeof entry.executable !== 'string') continue;
    if (entry.code.length > MAX_SCRIPT_CODE || entry.executable.length > MAX_SCRIPT_CODE) continue;
    if (!SCRIPT_ORIGINS.includes(entry.origin as ProjectScript['origin'])) continue;
    if (!SCRIPT_LANGUAGES.includes(entry.language as ProjectScript['language'])) continue;
    if (!SCRIPT_EVENTS.includes(entry.event as ProjectScript['event'])) continue;
    out.push({
      id: typeof entry.id === 'string' && entry.id ? entry.id : `script_${out.length + 1}`,
      name: typeof entry.name === 'string' ? entry.name : `脚本 ${out.length + 1}`,
      origin: entry.origin as ProjectScript['origin'],
      language: entry.language as ProjectScript['language'],
      event: entry.event as ProjectScript['event'],
      code: entry.code,
      executable: entry.executable,
      ...(typeof entry.label === 'string' && entry.label ? { label: entry.label } : {}),
      ...(Array.isArray(entry.calls) ? { calls: entry.calls.filter((call): call is string => typeof call === 'string') } : {}),
      ...(Array.isArray(entry.warnings) ? { warnings: entry.warnings.filter((line): line is string => typeof line === 'string') } : {}),
    });
  }
  return out.length ? out : undefined;
}

/** 所有页面统一为 PPT 16:9 自由画布；旧版 Word 文档流或无坐标块自动补齐坐标。 */
function sanitizePages(raw: unknown): ProjectDocument['pages'] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const pages = raw as ProjectDocument['pages'];
  return pages.map((page) => ({
    ...page,
    canvas: sanitizePageCanvas(page?.canvas) || { ...FREE_SLIDE_CANVAS },
    blocks: (page?.blocks || []).map((block, index) => ({
      ...block,
      frame: sanitizeBlockFrame(block?.frame, defaultBlockFrame(block?.type, index, index + 1)),
    })),
  }));
}

function sanitizeSourceFiles(raw: unknown): SourceFile[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: SourceFile[] = [];
  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    if (typeof entry.path !== 'string' || typeof entry.content !== 'string') continue;
    const path = entry.path.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!path || path.includes('..') || path.includes(':')) continue;
    if (entry.content.length > 500_000) continue;
    out.push({ path, content: entry.content });
  }
  return out.length ? out : undefined;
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
    const { variables: _rawVariables, entryPageId: _rawEntry, scripts: _rawScripts, pages: _rawPages, sourceFiles: _rawSource, outputMode: _rawOutput, ...rest } = raw;
    const outputMode: OutputMode | undefined = _rawOutput === 'spa' || _rawOutput === 'multi-html' ? _rawOutput : undefined;
    const sourceFiles = sanitizeSourceFiles(_rawSource);
    const sanitizedPages = sanitizePages(_rawPages);
    const pages = sanitizedPages && sanitizedPages.length > 0 ? sanitizedPages : blankPages(raw.mode);
    const variables = sanitizeVariables(_rawVariables);
    const scripts = sanitizeScripts(_rawScripts);
    const entryPageId = typeof _rawEntry === 'string' && pages.some((page) => page.id === _rawEntry && page.kind === 'level')
      ? _rawEntry : undefined;
    return {
      ...rest, pages,
      ...(variables ? { variables } : {}),
      ...(entryPageId ? { entryPageId } : {}),
      ...(scripts ? { scripts } : {}),
      ...(sourceFiles ? { sourceFiles } : {}),
      ...(outputMode ? { outputMode } : {}),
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
