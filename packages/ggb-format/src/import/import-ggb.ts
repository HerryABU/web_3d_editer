import { parseGgbXml } from '../geogebra/parse-document.ts';
import type { GgbDocument } from '../geogebra/model.ts';
import { looksLikeZip, readZipEntries } from '../zip/index.ts';
import { buildImportedProject, type ImportOptions, type ImportedGgbProject } from './project-builder.ts';

export interface ImportedGgbFile extends ImportedGgbProject {
  doc: GgbDocument;
}

function findGgbXmlPath(entries: Map<string, Uint8Array>): string | null {
  for (const path of entries.keys()) {
    const normalized = path.replace(/\\/g, '/');
    if (normalized === 'geogebra.xml' || normalized.endsWith('/geogebra.xml')) return path;
  }
  return null;
}

/** 从 .ggb（ZIP）字节中读取 geogebra.xml 文本。 */
export async function readGgbXml(bytes: Uint8Array): Promise<string> {
  if (!looksLikeZip(bytes)) {
    throw new Error('不是有效的 .ggb 文件：文件头不是 ZIP（PK）签名');
  }
  const entries = await readZipEntries(bytes);
  const xmlPath = findGgbXmlPath(entries);
  if (!xmlPath) throw new Error('不是有效的 .ggb 文件：压缩包内缺少 geogebra.xml');
  return new TextDecoder('utf-8').decode(entries.get(xmlPath));
}

/** 解析已解出的 geogebra.xml 文本并映射为编辑器项目。 */
export function importGgbXml(xml: string, options: ImportOptions = {}): ImportedGgbFile {
  const doc = parseGgbXml(xml);
  return { ...buildImportedProject(doc, options), doc };
}

/** 打开 .ggb 文件字节：解 ZIP → 读 geogebra.xml → 解析构造 → 生成项目文档。 */
export async function importGgbBytes(bytes: Uint8Array, options: ImportOptions = {}): Promise<ImportedGgbFile> {
  const xml = await readGgbXml(bytes);
  return importGgbXml(xml, options);
}
