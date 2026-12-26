import type { ProjectMode, UiFramework } from '@web3d/project-model';
import type { ViewportEngine } from '@web3d/scene-model';

export interface ProjectFile {
  /** 相对独立项目根目录的路径，例如 src/App.tsx */
  path: string;
  content: string;
}

export interface DependencyLicense {
  name: string;
  version: string;
  license: string;
  path?: string;
}

/** 与许可证清单 licenses.json 兼容的表结构，用于生成期白名单校验。 */
export interface LicenseTable {
  whitelist?: string[];
  dependencies: DependencyLicense[];
}

export interface GeneratedProject {
  name: string;
  slug: string;
  mode: ProjectMode;
  framework: UiFramework;
  engine: ViewportEngine;
  entry: string;
  /** 游戏模式：已定义的入口关卡页面 id */
  entryPageId?: string;
  files: ProjectFile[];
  /** 运行时依赖（许可证白名单检查对象） */
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  licenses: Record<string, { version: string; license: string }>;
  packageJson: string;
  licensesJson: string;
  totalBytes: number;
}

export class ProjectExportBlockedError extends Error {
  constructor(public violations: string[]) {
    super(`EXPORT BLOCKED: ${violations.join('; ')}`);
    this.name = 'ProjectExportBlockedError';
  }
}

export interface FrameworkEmitContext {
  name: string;
  slug: string;
  mode: ProjectMode;
  framework: UiFramework;
  engine: ViewportEngine;
  useScene: boolean;
  entry: string;
}
