import { collectTemplateVariables, formulaVariables } from '@web3d/formula-core';
import type { PageDocument, ProjectDocument } from '@web3d/project-model';

/** 从一个文本块中收集动态变量名（公式、状态机条件/文本、动态文本框）。 */
export function blockVariableNames(block: PageDocument['blocks'][number], out: string[] = []): string[] {
  const push = (names: string[]) => {
    for (const name of names) if (!out.includes(name)) out.push(name);
  };
  switch (block.type) {
    case 'formula':
      push(formulaVariables(block.source));
      break;
    case 'stateText':
      for (const state of block.states) {
        push(formulaVariables(state.when));
        push(collectTemplateVariables(state.text));
      }
      break;
    case 'textbox':
      if (block.dynamic) push(collectTemplateVariables(block.text));
      break;
    default:
      break;
  }
  return out;
}

/** 收集整个项目使用的动态变量名（按页面/块出现顺序去重）。 */
export function collectProjectVariables(pages: readonly PageDocument[]): string[] {
  const out: string[] = [];
  for (const page of pages) {
    for (const block of page.blocks) blockVariableNames(block, out);
  }
  return out;
}

/** 取项目的动态变量作用域（只保留有限数值）。 */
export function projectScope(project: ProjectDocument): Record<string, number | undefined> {
  const scope: Record<string, number | undefined> = {};
  for (const [name, value] of Object.entries(project.variables || {})) {
    if (typeof value === 'number' && Number.isFinite(value)) scope[name] = value;
  }
  return scope;
}
