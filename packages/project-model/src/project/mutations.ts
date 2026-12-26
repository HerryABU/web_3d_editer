import { createDefaultScene, type SceneDocument, type ViewportEngine } from '@web3d/scene-model';
import type { ProjectDocument, ProjectMode, UiFramework } from '../types/index.ts';
import { createModePages, findProjectTemplate } from '../templates/index.ts';

export interface CreateProjectOptions {
  mode?: ProjectMode;
  framework?: UiFramework;
  name?: string;
  scene?: SceneDocument;
  engine?: ViewportEngine;
  /** 可选：从模板目录直接生成页面（模式默认取模板所属模式） */
  templateId?: string;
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
    pages: template ? template.buildPages() : createModePages(mode),
  };
}

/** 切换项目模式：保留场景与项目名，按新模式重建页面预设。 */
export function withMode(project: ProjectDocument, mode: ProjectMode): ProjectDocument {
  if (project.mode === mode) return project;
  return { ...project, mode, pages: createModePages(mode) };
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

/** 设置或更新项目级动态变量值（空变量名或非有限数值返回原对象）。 */
export function withVariable(project: ProjectDocument, name: string, value: number): ProjectDocument {
  const key = name.trim();
  if (!key || !Number.isFinite(value)) return project;
  const variables = project.variables || {};
  if (variables[key] === value) return project;
  return { ...project, variables: { ...variables, [key]: value } };
}
