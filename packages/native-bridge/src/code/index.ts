/** 纯 TS 代码词法/生成/大纲模块：零 node 内置模块依赖，可同时用于 Node 回退与浏览器渲染进程。 */
export * from './types.ts';
export { codeTokenizeFallback } from './fallback-lexer.ts';
export {
  buildAstEmitDto, emitHtmlAstFallback, emitTokensFallback,
  type AstCodeMapping, type AstEmitNodeDto, type AstSourceNodeLike,
  type EmitHtmlAstResult, type EmitHtmlOptions,
} from './fallback-codegen.ts';
export {
  buildHtmlSymbolOutline, buildJsSymbolOutline, buildCssSymbolOutline, findBracketClose,
  lowerBoundTokenEnd, type CodeSymbolItem,
} from './outline.ts';
export {
  buildHtmlProblems, describeHtmlParseError, severityForHtmlParseError, lineColFromLineStarts,
  HTML_PARSE_ERROR_ZH, HTML_VOID_TAG_SET, HTML_OPTIONAL_END_TAG_SET,
  type HtmlProblemItem, type HtmlProblemSeverity, type HtmlProblemsReport, type Parse5DiagnosticLike,
} from './html-problems.ts';
export {
  KERNEL_EXECUTION_MODES, KERNEL_MODE_DESCRIPTORS, isKernelExecutionMode, normalizeKernelExecutionMode,
  type KernelExecutionMode, type KernelModeDescriptor,
} from './execution-mode.ts';
