import { parse as parse5, parseFragment as parse5Fragment, type DefaultTreeAdapterTypes as T, type ParserError } from 'parse5';
import type { AstAttribute, AstDiagnostic, AstRange, HtmlAstDocument, HtmlAstNode } from './types.ts';
import { HTML_VOID_TAGS, lineStartIndex, makeRangeFromStarts, reindexAst } from './ids.ts';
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
type RangeMaker = (start: number, end: number) => AstRange;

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

function locationRange(loc: Loc | null | undefined, map: OffsetMapper, make: RangeMaker): AstRange {
  return loc ? make(map(loc.startOffset), map(loc.endOffset)) : make(0, 0);
}

/** 把 parse5 WHATWG 树迭代转换为带源码区间与稳定 ID 的可编辑 AST。 */
function convertTree(docNode: T.Document | T.DocumentFragment, source: string, mode: 'html' | 'fragment', map: OffsetMapper, make: RangeMaker): HtmlAstNode {
  const root: HtmlAstNode = {
    id: 'n0',
    kind: 'document',
    name: mode === 'html' ? '#document' : '#document-fragment',
    attrs: [],
    text: '',
    children: [],
    parentId: null,
    depth: 0,
    range: make(0, source.length),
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
      range: locationRange(loc, map, make),
    };

    if ('tagName' in child) {
      const element = child as T.Element;
      const startTag = element.sourceCodeLocation?.startTag;
      const endTag = element.sourceCodeLocation?.endTag;
      const attrs: AstAttribute[] = element.attrs.map((attr) => ({
        name: attr.name,
        value: attr.value,
        range: locationRange(element.sourceCodeLocation?.attrs?.[attr.name], map, make),
      }));
      node.name = element.tagName;
      node.namespace = element.namespaceURI;
      node.attrs = attrs;
      node.startTag = startTag ? locationRange(startTag, map, make) : undefined;
      node.endTag = endTag ? locationRange(endTag, map, make) : undefined;
      node.voidElement = HTML_VOID_TAGS.has(element.tagName);
      node.selfClosing = Boolean(startTag && !endTag && source.slice(startTag.endOffset - 2, startTag.endOffset) === '/>');
      node.synthetic = !startTag;
      if (startTag && endTag) node.range = make(map(startTag.startOffset), map(endTag.endOffset));
      else if (startTag) node.range = make(map(startTag.startOffset), map(startTag.endOffset));
      else if (endTag) node.range = make(map(endTag.startOffset), map(endTag.endOffset));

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
      node.range = locationRange(loc, map, make);
      targetList.push(node);
      continue;
    }
    if (child.nodeName === '#comment') {
      const comment = child as T.CommentNode;
      node.kind = 'comment';
      node.name = '#comment';
      node.text = comment.data;
      node.range = locationRange(loc, map, make);
      targetList.push(node);
      continue;
    }
    if (child.nodeName === '#documentType') {
      const dt = child as T.DocumentType;
      node.kind = 'doctype';
      node.name = '#documentType';
      node.text = `<!DOCTYPE ${dt.name}>`;
      node.doctype = { name: dt.name, publicId: dt.publicId || '', systemId: dt.systemId || '' };
      node.range = locationRange(loc, map, make);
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
  const starts = lineStartIndex(input);
  const mode = options.fragment ? 'fragment' : 'html';
  const recovered = recoverBrokenAttributeQuotes(input);
  const map = createOffsetMapper(recovered.insertAt);
  if (recovered.insertAt.length > 0 && diagnostics.length < maxDiagnostics) {
    // insertAt 是 recovered.html 中的插入点，映射前位置即原文对应偏移附近（减去此前已插入字符数）
    const approxOrig = Math.max(0, Math.min(input.length, recovered.insertAt[0]));
    let line0 = 0;
    let lo = 0, hi = starts.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (starts[mid] <= approxOrig) lo = mid + 1; else hi = mid;
    }
    line0 = Math.max(0, lo - 1);
    diagnostics.push({
      code: 'attribute-quote-recovery',
      message: `HTML 容错：共修复 ${recovered.insertAt.length} 处未闭合属性引号（首处位于此附近）`,
      line: line0 + 1,
      col: approxOrig - starts[line0] + 1,
      start: approxOrig,
      end: Math.min(input.length, approxOrig + 24),
      severity: 'warning',
    });
  }
  const onParseError = (error: ParserError) => {
    if (diagnostics.length < maxDiagnostics) {
      const rawStart = Math.max(0, Math.min(input.length, map(error.startOffset)));
      const rawEnd = Math.max(rawStart, Math.min(input.length, map(Math.max(error.startOffset + 1, error.endOffset || error.startOffset + 1))));
      let line = error.startLine;
      let col = error.startCol;
      if (recovered.insertAt.length > 0) {
        let lo = 0, hi = starts.length;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (starts[mid] <= rawStart) lo = mid + 1; else hi = mid;
        }
        const l0 = Math.max(0, lo - 1);
        line = l0 + 1;
        col = rawStart - starts[l0] + 1;
      }
      diagnostics.push({
        code: error.code,
        message: `HTML 规范容错：${error.code}`,
        line,
        col,
        start: rawStart,
        end: rawEnd,
      });
    }
  };
  const tree = options.fragment
    ? parse5Fragment(recovered.html, { sourceCodeLocationInfo: true, onParseError })
    : parse5(recovered.html, { sourceCodeLocationInfo: true, onParseError });
  const make: RangeMaker = (start, end) => makeRangeFromStarts(starts, start, end);
  const root = convertTree(tree, input, mode, map, make);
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
