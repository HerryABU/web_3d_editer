import { importPptx } from '@web3d/pptx-import';
import { coerceProject, type ProjectDocument } from '@web3d/project-model';
import type { ViewportEngine } from '@web3d/scene-model';
import type { UiFramework } from '@web3d/project-model';

export interface PptxLoadOutcome {
  project: ProjectDocument;
  html: string;
  slideCount: number;
  warnings: string[];
  message: string;
}

/** 依据扩展名或 ZIP 内的 OOXML 特征判断是否为 .pptx。 */
export function isPptxName(name: string): boolean {
  return /\.pptx$/i.test(name);
}

export function isPptxBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, Math.min(bytes.length, 65536)));
  return text.includes('ppt/presentation.xml');
}

/** 把 .pptx 导入为 PPT 16:9 可编辑项目，并附带转换后的 HTML 成品源码。 */
export async function loadPptxProject(
  bytes: Uint8Array,
  fileName: string,
  fallback: { engine: ViewportEngine; framework: UiFramework },
): Promise<PptxLoadOutcome> {
  const name = fileName.replace(/\.pptx$/i, '') || '导入演示文稿';
  const result = await importPptx(bytes, name);
  const base = coerceProject(result.project, fallback);
  if (!base) throw new Error('PPTX 转换结果无法识别为项目文档');
  const project: ProjectDocument = {
    ...base,
    name,
    sourceFiles: [{ path: `${name}.html`, content: result.html }],
  };
  return {
    project,
    html: result.html,
    slideCount: result.slideCount,
    warnings: result.warnings,
    message: `已导入 PPTX：${fileName} · ${result.slideCount} 张幻灯片 → 16:9 PPT 画布与 HTML/CSS/JS`,
  };
}
