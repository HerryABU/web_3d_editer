import { PAGE_KIND_CATALOG, type PageKind, type ProjectMode } from '@web3d/project-model';

export function pageKindLabel(kind: PageKind): string {
  return PAGE_KIND_CATALOG.find((item) => item.kind === kind)?.label || kind;
}

/** 当前模式下允许的页面类型（文档模式可在幻灯片 / 文档页间切换）。 */
export function allowedPageKinds(mode: ProjectMode): PageKind[] {
  if (mode === 'game') return ['level'];
  if (mode === 'demo') return ['demo'];
  return ['slide', 'doc'];
}
