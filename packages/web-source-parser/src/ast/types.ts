/** 可编辑 AST 的源码位置（UTF-16 偏移 + 1-based 行列）。 */
export interface AstRange {
  start: number;
  end: number;
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
}

export interface AstAttribute {
  name: string;
  value: string;
  /** 属性在源码中的精确位置，来自 parse5 location.attrs。 */
  range?: AstRange;
}

export type AstNodeKind = 'document' | 'element' | 'text' | 'comment' | 'doctype';

export interface AstDoctype {
  name: string;
  publicId: string;
  systemId: string;
}

/** 单一扁平索引的可编辑 HTML 节点；children 保序，id 为根路径（n0 / n0.2 / n0.2.1）。 */
export interface HtmlAstNode {
  id: string;
  kind: AstNodeKind;
  name: string;
  namespace?: string;
  attrs: AstAttribute[];
  text: string;
  doctype?: AstDoctype;
  children: HtmlAstNode[];
  parentId: string | null;
  depth: number;
  range: AstRange;
  startTag?: AstRange;
  endTag?: AstRange;
  /** template 元素的 content fragment 子节点。 */
  templateChildren?: HtmlAstNode[];
  voidElement?: boolean;
  selfClosing?: boolean;
  /** parse5 推断补全、源码中并无开始标签的节点（如隐含的 <tbody>）。 */
  synthetic?: boolean;
}

export interface AstDiagnostic {
  code: string;
  message: string;
  line: number;
  col: number;
  /** UTF-16 源码偏移（可选，供错误波浪线与精确选中使用） */
  start?: number;
  end?: number;
  severity?: 'error' | 'warning' | 'info';
}

export interface HtmlAstStats {
  nodes: number;
  elements: number;
  maxDepth: number;
  bytes: number;
  parseMs: number;
  truncated: boolean;
}

export interface HtmlAstDocument {
  source: string;
  root: HtmlAstNode;
  index: Map<string, HtmlAstNode>;
  diagnostics: AstDiagnostic[];
  stats: HtmlAstStats;
  /** html = 完整文档；fragment = DOM 片段 / outerHTML 子集。 */
  mode: 'html' | 'fragment';
}

/** 新建节点的声明式描述。 */
export interface AstNodeSpec {
  kind?: 'element' | 'text' | 'comment';
  name?: string;
  attrs?: Record<string, string>;
  text?: string;
  namespace?: string;
  children?: AstNodeSpec[];
}

export type HtmlAstEdit =
  | { type: 'set-attr'; id: string; name: string; value: string }
  | { type: 'remove-attr'; id: string; name: string }
  | { type: 'rename-tag'; id: string; name: string }
  | { type: 'set-text'; id: string; text: string }
  | { type: 'append-child'; parentId: string; node: AstNodeSpec }
  | { type: 'insert-before'; siblingId: string; node: AstNodeSpec }
  | { type: 'insert-after'; siblingId: string; node: AstNodeSpec }
  | { type: 'remove-node'; id: string }
  | { type: 'move-node'; id: string; targetParentId: string; beforeId?: string | null }
  | { type: 'duplicate-node'; id: string }
  | { type: 'wrap-node'; id: string; tag: string };

export interface HtmlAstEditResult {
  ast: HtmlAstDocument;
  /** 本次编辑实际替换的源码片段（按偏移升序）。 */
  patches: Array<{ start: number; end: number; text: string }>;
  strategy: 'surgical' | 'reserialize';
  description: string;
}

export interface CssAstRule {
  id: string;
  selector: string;
  declarations: Array<{ property: string; value: string; important: boolean; range?: AstRange }>;
  atRule?: string;
  range?: AstRange;
  urls: string[];
}

export interface CssAstDocument {
  source: string;
  rules: CssAstRule[];
  imports: string[];
  urls: string[];
  diagnostics: AstDiagnostic[];
}

export type CssAstEdit =
  | { type: 'set-declaration'; ruleId: string; property: string; value: string }
  | { type: 'remove-declaration'; ruleId: string; property: string }
  | { type: 'set-selector'; ruleId: string; selector: string };

export interface JsAstSymbol {
  name: string;
  kind: 'import' | 'export' | 'function' | 'class' | 'variable' | 'call';
  source?: string;
  range?: AstRange;
}

export interface JsAstDocument {
  source: string;
  symbols: JsAstSymbol[];
  imports: string[];
  exports: string[];
  calls: string[];
  diagnostics: AstDiagnostic[];
  /** acorn 成功为 true；语法超纲时回退到词法扫描。 */
  strictAst: boolean;
}

export interface ThirdPartyHtmlAsset {
  path: string;
  content: string;
}

export interface ThirdPartyHtmlImport {
  ast: HtmlAstDocument;
  css: CssAstDocument;
  js: JsAstDocument;
  /** 保留原样的全部文件（主 HTML + 同目录 CSS/JS 资源）。 */
  files: ThirdPartyHtmlAsset[];
  entryPath: string;
  title: string;
  /** 抽取出的可编辑页面块（用于画布映射）。 */
  editableBlocks: Array<{
    tag: string;
    text: string;
    attrs: Record<string, string>;
    astId: string;
    range: AstRange;
  }>;
  stats: {
    htmlNodes: number;
    cssRules: number;
    jsSymbols: number;
    diagnostics: number;
    bytes: number;
    parseMs: number;
    truncatedBlocks?: boolean;
  };
}
