import type { ProjectDocument } from '@web3d/project-model';
import { serializeGgbXml } from '../geogebra/serialize-document.ts';
import { buildZipArchive, type ZipInput } from '../zip/index.ts';
import { buildGgbDocument, type BuiltGgbExport } from './document-builder.ts';

export interface ExportGgbOptions {
  /** construction date（缺省为当天 YYYY-MM-DD；测试可传固定值保证字节稳定） */
  date?: string;
  /** 可选的缩略图 PNG，写入 geogebra_thumbnail.png */
  thumbnailPng?: Uint8Array;
}

export interface GgbXmlExport extends BuiltGgbExport {
  xml: string;
}

export interface GgbExportResult extends GgbXmlExport {
  bytes: Uint8Array;
}

/** 只生成 geogebra.xml 文本（不打包 ZIP）。 */
export function exportGgbXml(project: ProjectDocument, options: ExportGgbOptions = {}): GgbXmlExport {
  const built = buildGgbDocument(project, { date: options.date });
  return { ...built, xml: serializeGgbXml(built.doc) };
}

/** 项目 → .ggb 字节（ZIP：geogebra.xml + 可选 geogebra_thumbnail.png）。 */
export async function exportGgb(project: ProjectDocument, options: ExportGgbOptions = {}): Promise<GgbExportResult> {
  const xmlExport = exportGgbXml(project, options);
  const entries: ZipInput[] = [
    { path: 'geogebra.xml', data: xmlExport.xml },
    { path: 'geogebra_javascript.js', data: xmlExport.globalJavaScript },
  ];
  if (options.thumbnailPng && options.thumbnailPng.length > 0) {
    entries.push({ path: 'geogebra_thumbnail.png', data: options.thumbnailPng });
  }
  const bytes = await buildZipArchive(entries);
  return { ...xmlExport, bytes };
}
