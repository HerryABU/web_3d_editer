/**
 * 编辑器 ↔ GeoGebra `.ggb` 纯逻辑：加载 .ggb 为项目、把当前项目导出为 .ggb 字节。
 * 不接触 DOM，便于单测；文件选择与下载由 App.tsx 负责。
 */
import { exportGgb, importGgbBytes, looksLikeZip } from '@web3d/ggb-format';
import type { ProjectDocument, UiFramework } from '@web3d/project-model';
import type { ViewportEngine } from '@web3d/scene-model';

export interface GgbLoadOutcome {
  project: ProjectDocument;
  /** 控制台日志文案 */
  message: string;
  warnings: string[];
}

export interface GgbSaveOutcome {
  filename: string;
  bytes: Uint8Array;
  message: string;
  warnings: string[];
}

/** 判断文件名是否为 GeoGebra 构造文件（.ggb）。 */
export function isGgbFileName(name: string): boolean {
  return /\.ggb$/i.test(name.trim());
}

/** 字节流是否像 .ggb（ZIP 容器，PK\x03\x04 开头）。 */
export function isGgbBytes(bytes: Uint8Array): boolean {
  return looksLikeZip(bytes);
}

/** 由项目名生成安全的 .ggb 下载文件名。 */
export function ggbExportFilename(project: ProjectDocument): string {
  const base = (project.name || '').trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').slice(0, 80);
  return `${base || 'web3d-scene'}.ggb`;
}

/** 把 .ggb 文件字节导入为编辑器项目，并生成日志摘要。 */
export async function loadGgbProject(
  bytes: Uint8Array,
  fallback: { engine?: ViewportEngine; framework?: UiFramework } = {},
): Promise<GgbLoadOutcome> {
  const result = await importGgbBytes(bytes, { engine: fallback.engine, framework: fallback.framework });
  const textCount = result.project.pages.reduce((sum, page) => sum + page.blocks.filter((block) => block.type === 'textbox').length, 0);
  const parts = [
    `共 ${result.scan.totalElements} 个对象`,
    `3D 场景映射球体 ${result.scene.spheres} / 点 ${result.scene.points}`,
    `文本框 ${textCount}`,
    `变量 ${Object.keys(result.project.variables || {}).length}`,
  ];
  const scriptCount = result.project.scripts?.length ?? 0;
  if (scriptCount > 0) parts.push(`GeoGebra 脚本 ${scriptCount}`);
  if (result.warnings.length > 0) parts.push(`提示 ${result.warnings.length} 条`);
  return {
    project: result.project,
    warnings: result.warnings,
    message: `已导入 GeoGebra 构造「${result.project.name}」：${parts.join(' · ')}`,
  };
}

/** 把当前项目导出为 .ggb 字节，并生成文件名与日志摘要。 */
export async function planGgbExport(
  project: ProjectDocument,
  options: { date?: string; thumbnailPng?: Uint8Array } = {},
): Promise<GgbSaveOutcome> {
  const result = await exportGgb(project, options);
  const { stats } = result;
  const filename = ggbExportFilename(project);
  const parts = [
    `球体 ${stats.spheres}`,
    `点 ${stats.points}`,
    `盒体 ${stats.boxes}`,
    `变量 ${stats.variables}`,
    `文本 ${stats.texts}`,
    `脚本 ${stats.scripts}`,
    `${(result.bytes.length / 1024).toFixed(1)} KB`,
  ];
  return {
    filename,
    bytes: result.bytes,
    warnings: result.warnings,
    message: `已导出 GeoGebra 文件 ${filename}（${parts.join(' · ')}）`,
  };
}
