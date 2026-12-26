import { createDefaultScene, type SceneDocument, type ViewportEngine } from '@web3d/scene-model';
import type { ProjectDocument, ProjectMode, UiFramework } from '../types/index.ts';
import { blankPages } from '../templates/index.ts';
import { createModePages, findProjectTemplate } from '../templates/index.ts';

export interface CreateProjectOptions {
  mode?: ProjectMode;
  framework?: UiFramework;
  name?: string;
  scene?: SceneDocument;
  engine?: ViewportEngine;
  /** 可选：从模板目录直接生成页面（模式默认取模板所属模式） */
  templateId?: string;
  /** 以单张空白页起步（新建项目 / 新页面），忽略模板与预设内容 */
  blank?: boolean;
}

/** 创建完整项目文档（场景沿用现有场景树模型，页面按模板或模式带预设）。 */
export function createProject(options: CreateProjectOptions = {}): ProjectDocument {
  const template = options.templateId ? findProjectTemplate(options.templateId) : undefined;
  const mode = options.mode || template?.mode || 'project';
  const scene = options.scene || createDefaultScene(options.engine || 'threejs');
  return {
    schemaVersion: 1,
    name: options.name || 'web3d-project',
    mode,
    framework: options.framework || 'react',
    scene,
    pages: options.blank ? blankPages(mode) : (template ? template.buildPages() : createModePages(mode)),
  };
}

/** 新建空白项目：只有一张空白页面，3D 演示 / 图形条 / 文本框等由用户后续插入。 */
export function createBlankProject(options: Omit<CreateProjectOptions, 'templateId' | 'blank'> = {}): ProjectDocument {
  return createProject({ ...options, blank: true });
}

/** 切换项目模式：保留场景与项目名，按新模式从一张空白页重建（入口需重新定义）。 */
export function withMode(project: ProjectDocument, mode: ProjectMode): ProjectDocument {
  if (project.mode === mode) return project;
  const { entryPageId: _entry, ...rest } = project;
  return { ...rest, mode, pages: blankPages(mode) };
}

export function withFramework(project: ProjectDocument, framework: UiFramework): ProjectDocument {
  return project.framework === framework ? project : { ...project, framework };
}

export function withName(project: ProjectDocument, name: string): ProjectDocument {
  return { ...project, name };
}

export function withScene(project: ProjectDocument, scene: SceneDocument): ProjectDocument {
  return { ...project, scene };
}

export function withPages(project: ProjectDocument, pages: ProjectDocument['pages']): ProjectDocument {
  return { ...project, pages };
}

/** 设置游戏入口关卡（只接受当前项目里的关卡页；pageId 传 null 清除入口）。 */
export function withEntryPage(project: ProjectDocument, pageId: string | null): ProjectDocument {
  if (pageId === null) {
    if (!project.entryPageId) return project;
    const { entryPageId: _entry, ...rest } = project;
    return rest;
  }
  const page = project.pages.find((item) => item.id === pageId);
  if (!page || page.kind !== 'level' || project.entryPageId === pageId) return project;
  return { ...project, entryPageId: pageId };
}

/** 解析当前项目有效的游戏入口页 id；未定义或页面已失效时返回 null。 */
export function resolveEntryPageId(project: ProjectDocument): string | null {
  const page = project.pages.find((item) => item.id === project.entryPageId && item.kind === 'level');
  return page ? page.id : null;
}

/** 设置或更新项目级动态变量值（空变量名或非有限数值返回原对象）。 */
export function withVariable(project: ProjectDocument, name: string, value: number): ProjectDocument {
  const key = name.trim();
  if (!key || !Number.isFinite(value)) return project;
  const variables = project.variables || {};
  if (variables[key] === value) return project;
  return { ...project, variables: { ...variables, [key]: value } };
}
