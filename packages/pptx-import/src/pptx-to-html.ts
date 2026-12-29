import { createBlankProject, type ProjectDocument } from '@web3d/project-model';
import { publishHtml } from '@web3d/project-codegen';
import { parsePptx } from './parse-pptx.ts';
import { convertPptxToPages } from './slide-to-blocks.ts';

export interface PptxImportResult {
  project: ProjectDocument;
  /** 可直接保存/打开的成品 HTML（含内置 CSS/JS 与 16:9 画布坐标） */
  html: string;
  warnings: string[];
  slideCount: number;
}

/** 将 .pptx 字节导入为 PPT 16:9 项目文档并生成独立 HTML/CSS/JS。 */
export async function importPptx(bytes: Uint8Array, name = 'imported-pptx'): Promise<PptxImportResult> {
  const doc = await parsePptx(bytes);
  const pages = convertPptxToPages(doc);
  const project: ProjectDocument = {
    ...createBlankProject({ name }),
    pages,
  };
  const html = publishHtml(project).files[0].content;
  return { project, html, warnings: doc.warnings, slideCount: pages.length };
}
