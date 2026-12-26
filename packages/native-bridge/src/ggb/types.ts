/** ZIP 中央目录条目（本地头偏移用于直接切片解压）。 */
export interface ZipIndexEntry {
  path: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  crc32: number;
  localHeaderOffset: number;
}

/** 从 geogebra.xml 扫描出的脚本命中。 */
export interface GgbScriptHit {
  label: string;
  trigger: 'click' | 'update';
  language: 'geogebra-script' | 'javascript';
  code: string;
}
