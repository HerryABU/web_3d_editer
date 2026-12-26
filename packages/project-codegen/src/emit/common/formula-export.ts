import { analyzeFormula } from '@web3d/formula-core';
import type { PageDocument, ProjectDocument } from '@web3d/project-model';

/** 导出给独立项目的页面：公式块预先算好 LaTeX，运行时只需要求值结果。 */
export function exportPages(pages: readonly PageDocument[]): PageDocument[] {
  return pages.map((page) => ({
    ...page,
    blocks: page.blocks.map((block) => (
      block.type === 'formula'
        ? { ...block, latex: analyzeFormula(block.source).latex } as PageDocument['blocks'][number]
        : block
    )),
  }));
}

/** 导出前整理项目级动态变量，只保留有限数值。 */
export function exportVariables(project: ProjectDocument): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [name, value] of Object.entries(project.variables || {})) {
    if (name.trim() && typeof value === 'number' && Number.isFinite(value)) out[name] = value;
  }
  return out;
}
