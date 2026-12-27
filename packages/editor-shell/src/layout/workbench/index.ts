export {
  CodeSurface, CODE_LINE_HEIGHT,
  type CodeRevealRequest, type CodeSurfaceProps, type CodeSurfaceDiagnostic,
} from './CodeSurface.tsx';
export { ProblemsView, type ProblemItem, type ProblemsViewProps } from './ProblemsView.tsx';
export {
  SourceFilesExplorer,
  type ExplorerFileEntry, type ExplorerImportSummary, type SourceFilesExplorerProps,
} from './SourceFilesExplorer.tsx';
export { Minimap } from './Minimap.tsx';
export { SymbolOutlineView } from './SymbolOutlineView.tsx';
export { TokenStreamView } from './TokenStreamView.tsx';
export { KernelDiagnosticsView } from './KernelDiagnosticsView.tsx';
export {
  WorkbenchFrame, type WorkbenchActivityItem, type WorkbenchBottomTab, type WorkbenchFrameProps, type WorkbenchTab,
} from './WorkbenchFrame.tsx';
export * from './token-helpers.ts';
export * from './highlight-model.ts';
