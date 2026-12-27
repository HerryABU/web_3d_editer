import { parse as parse5, parseFragment as parse5Fragment, type DefaultTreeAdapterTypes as T, type ParserError } from 'parse5';
import type { AstAttribute, AstDiagnostic, HtmlAstDocument, HtmlAstNode } from './types.ts';
import { HTML_VOID_TAGS, makeRange, reindexAst } from './ids.ts';
import { recoverBrokenAttributeQuotes } from '../html/quote-recovery.ts';

export interface ParseHtmlAstOptions {
  /** 按 DOM 片段解析（例如 outerHTML / innerHTML 粘贴），默认按完整文档解析。 */
  fragment?: boolean;
  /** 最多保留的诊断条数，默认 200，避免超大脏 HTML 撑爆内存。 */
  maxDiagnostics?: number;
}

const MAX_DIAGNOSTICS = 200;

type Loc = { startOffset: number; endOffset: number };
type OffsetMapper = (offset: number) => number;

/** 把语法修复后源码的偏移映射回用户原始源码，保证每个 AST 节点定位准确。 */
function createOffsetMapper(insertAt: number[]): OffsetMapper {
  if (insertAt.length === 0) return (offset) => offset;
  const recoveredPositions: number[] = [];
  let shifted = 0;
  for (const at of insertAt) {
    recoveredPositions.push(at + shifted);
    shifted += 1;
  }
  return (offset: number): number => {
    let lo = 0;
    let hi = recoveredPositions.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (recoveredPositions[mid] < offset) lo = mid + 1; else hi = mid;
    }
    return offset - lo;
  };
}

function locationRange(source: string, loc: Loc | null | undefined, map: OffsetMapper) {
  return loc ? makeRange(source, map(loc.startOffset), map(loc.endOffset)) : makeRange(source, 0, 0);
}

/** 把 parse5 WHATWG 树迭代转换为带源码区间与稳定 ID 的可编辑 AST。 */
function convertTree(docNode: T.Document | T.DocumentFragment, source: string, mode: 'html' | 'fragment', map: OffsetMapper): HtmlAstNode {
  const root: HtmlAstNode = {
    id: 'n0',
    kind: 'document',
    name: mode === 'html' ? '#document' : '#document-fragment',
    attrs: [],
    text: '',
    children: [],
    parentId: null,
    depth: 0,
    range: makeRange(source, 0, source.length),
  };
  type Frame = { ast: HtmlAstNode; children: T.ChildNode[]; index: number; isTemplateContent?: boolean };
  const stack: Frame[] = [{ ast: root, children: docNode.childNodes as T.ChildNode[], index: 0 }];

  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.index >= frame.children.length) { stack.pop(); continue; }
    const child = frame.children[frame.index++];
    const loc = child.sourceCodeLocation;
    const targetList = frame.isTemplateContent ? frame.ast.templateChildren! : frame.ast.children;
    const node: HtmlAstNode = {
      id: '',
      kind: 'element',
      name: '',
      attrs: [],
      text: '',
      children: [],
      parentId: frame.ast.id,
      depth: 0,
      range: locationRange(source, loc, map),
    };

    if ('tagName' in child) {
      const element = child as T.Element;
      const startTag = element.sourceCodeLocation?.startTag;
      const endTag = element.sourceCodeLocation?.endTag;
      const attrs: AstAttribute[] = element.attrs.map((attr) => ({
        name: attr.name,
        value: attr.value,
        range: locationRange(source, element.sourceCodeLocation?.attrs?.[attr.name], map),
      }));
      node.name = element.tagName;
      node.namespace = element.namespaceURI;
      node.attrs = attrs;
      node.startTag = startTag ? locationRange(source, startTag, map) : undefined;
      node.endTag = endTag ? locationRange(source, endTag, map) : undefined;
      node.voidElement = HTML_VOID_TAGS.has(element.tagName);
      node.selfClosing = Boolean(startTag && !endTag && source.slice(startTag.endOffset - 2, startTag.endOffset) === '/>');
      node.synthetic = !startTag;
      if (startTag && endTag) node.range = makeRange(source, startTag.startOffset, endTag.endOffset);
      else if (startTag) node.range = makeRange(source, startTag.startOffset, startTag.endOffset);
      else if (endTag) node.range = makeRange(source, endTag.startOffset, endTag.endOffset);

      if (element.tagName === 'template') {
        const tpl = element as T.Template;
        node.templateChildren = [];
        targetList.push(node);
        stack.push({ ast: node, children: tpl.content.childNodes as T.ChildNode[], index: 0, isTemplateContent: true });
      } else {
        targetList.push(node);
        if (element.childNodes.length > 0) {
          stack.push({ ast: node, children: element.childNodes as T.ChildNode[], index: 0 });
        }
      }
      continue;
    }

    if (child.nodeName === '#text') {
      const text = child as T.TextNode;
      node.kind = 'text';
      node.name = '#text';
      node.text = text.value;
      node.range = locationRange(source, loc, map);
      targetList.push(node);
      continue;
    }
    if (child.nodeName === '#comment') {
      const comment = child as T.CommentNode;
      node.kind = 'comment';
      node.name = '#comment';
      node.text = comment.data;
      node.range = locationRange(source, loc, map);
      targetList.push(node);
      continue;
    }
    if (child.nodeName === '#documentType') {
      const dt = child as T.DocumentType;
      node.kind = 'doctype';
      node.name = '#documentType';
      node.text = `<!DOCTYPE ${dt.name}>`;
      node.doctype = { name: dt.name, publicId: dt.publicId || '', systemId: dt.systemId || '' };
      node.range = locationRange(source, loc, map);
      targetList.push(node);
      continue;
    }
  }
  return root;
}

/** WHATWG HTML5 规范级解析：完整文档、DOM 片段、SVG/MathML、template、表格修复均支持，永不抛错。 */
export function parseHtmlAst(source: string, options: ParseHtmlAstOptions = {}): HtmlAstDocument {
  const started = performance.now();
  const input = source.replace(/^\uFEFF/, '');
  const maxDiagnostics = options.maxDiagnostics ?? MAX_DIAGNOSTICS;
  const diagnostics: AstDiagnostic[] = [];
  const onParseError = (error: ParserError) => {
    if (diagnostics.length < maxDiagnostics) {
      diagnostics.push({
        code: error.code,
        message: `HTML 规范容错：${error.code}`,
        line: error.startLine,
        col: error.startCol,
      });
    }
  };
  const mode = options.fragment ? 'fragment' : 'html';
  const recovered = recoverBrokenAttributeQuotes(input);
  const map = createOffsetMapper(recovered.insertAt);
  if (recovered.insertAt.length > 0 && diagnostics.length < maxDiagnostics) {
    diagnostics.push({
      code: 'attribute-quote-recovery',
      message: `HTML 容错：修复 ${recovered.insertAt.length} 处未闭合属性引号`,
      line: 1,
      col: 1,
    });
  }
  const tree = options.fragment
    ? parse5Fragment(recovered.html, { sourceCodeLocationInfo: true, onParseError })
    : parse5(recovered.html, { sourceCodeLocationInfo: true, onParseError });
  const root = convertTree(tree, input, mode, map);
  const index = reindexAst(root);
  let elements = 0;
  let maxDepth = 0;
  for (const node of index.values()) {
    if (node.kind === 'element') elements += 1;
    if (node.depth > maxDepth) maxDepth = node.depth;
  }
  return {
    source: input,
    root,
    index,
    diagnostics,
    stats: {
      nodes: index.size,
      elements,
      maxDepth,
      bytes: input.length,
      parseMs: performance.now() - started,
      truncated: diagnostics.length >= maxDiagnostics,
    },
    mode,
  };
}
