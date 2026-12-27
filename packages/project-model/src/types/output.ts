/** 成品形态：SPA 单页应用（页面作为可逐步展开的步骤） vs 多 HTML 文件（每页独立 HTML）。 */
export type OutputMode = 'spa' | 'multi-html';

export const DEFAULT_OUTPUT_MODE: OutputMode = 'multi-html';

export function outputModeLabel(mode: OutputMode): string {
  return mode === 'spa' ? 'SPA 单页应用' : '多 HTML 文件';
}

/** 多 HTML 模式下的页面文件名；SPA 模式统一为 index.html。 */
export function outputFileName(mode: OutputMode, pageTitle: string, index: number, slugify: (text: string, fallback: string) => string): string {
  if (mode === 'spa') return 'index.html';
  return `${String(index + 1).padStart(2, '0')}-${slugify(pageTitle, 'page')}.html`;
}
