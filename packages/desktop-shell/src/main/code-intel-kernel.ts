import { createNativeRuntime, type NativeRuntime } from '@web3d/native-bridge';
import {
  buildAstEmitDto, buildCssSymbolOutline, buildHtmlSymbolOutline, buildJsSymbolOutline,
  buildHtmlProblems, detectCodeLanguage, TOKEN_KIND,
  type CodeLanguage, type CodeSymbolItem, type CodeTokenizeResult, type EmitHtmlOptions,
} from '@web3d/native-bridge/code';
import {
  parseCssAst, parseHtmlAst, parseJsAst, type HtmlAstNode,
} from '@web3d/web-source-parser';

export interface CodeDiagnosticItem {
  line: number;
  col: number;
  message: string;
  severity: 'error' | 'warning' | 'info';
  source: string;
  code?: string;
  start?: number;
  end?: number;
}

export interface KernelCodeIntelligencePayload extends CodeTokenizeResult {
  language: CodeLanguage;
  outline: CodeSymbolItem[];
  diagnostics: CodeDiagnosticItem[];
  imports: string[];
  exports: string[];
  crossCheck: {
    rustTokens: number;
    cppTags: number | null;
    cppMaxDepth: number | null;
    astNodes: number | null;
    astElements: number | null;
    astMaxDepth: number | null;
    strictJsAst: boolean | null;
    cssRules: number | null;
  };
  kernel: {
    nativeLayers: string[];
    lexMs: number;
    outlineMs: number;
    astMs: number;
    totalMs: number;
    node: string;
    utf8Valid: boolean;
  };
}

export interface GenerateHtmlInput {
  source?: string;
  root?: HtmlAstNode;
  fragment?: boolean;
  options?: EmitHtmlOptions;
}

export interface KernelGenerateHtmlResult {
  code: string;
  mappings: Array<{ id: string; start: number; end: number }>;
  verification: {
    roundTripOk: boolean;
    sourceElements: number;
    generatedElements: number;
    verifyDiagnostics: number;
  };
  highlight: CodeTokenizeResult;
  kernel: {
    engine: string;
    emitMs: number;
    verifyMs: number;
    lexMs: number;
    nativeLayers: string[];
  };
}

function countElements(root: HtmlAstNode): number {
  let count = 0;
  const stack: HtmlAstNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.kind === 'element') count += 1;
    for (const child of node.children || []) stack.push(child);
  }
  return count;
}

/** 由 lineStarts（UTF-16 行首表）二分定位行号与 1-based 列号。 */
export function lineColFromLineStarts(lineStarts: Uint32Array, pos: number, sourceLength: number): { line: number; col: number } {
  const p = Math.max(0, Math.min(pos, sourceLength));
  let lo = 0, hi = lineStarts.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lineStarts[mid] <= p) lo = mid + 1;
    else hi = mid;
  }
  const line0 = Math.max(0, lo - 1);
  return { line: line0 + 1, col: p - lineStarts[line0] + 1 };
}

function isFragmentLike(source: string): boolean {
  return !/<!doctype\s+html|<html\b/i.test(source.slice(0, 2000));
}

/**
 * Node.js + V8 代码智能内核：调度 Rust 词法扫描、C++ 代码生成与 V8 语法 AST（parse5/Acorn/PostCSS）。
 * 底层生成留给 Rust/C++/Node，渲染层仅消费 TypedArray 与轻量符号/诊断对象。
 */
export function createCodeIntelKernel(runtime: NativeRuntime = createNativeRuntime()) {
  function describeLayers(): string[] {
    return runtime.describe().filter((l) => l.loaded).map((l) => `${l.name}=${l.version ?? '?'}`);
  }

  function tokenize(source: string, languageOrPath = 'auto', maxTokens?: number): KernelCodeIntelligencePayload {
    if (typeof source !== 'string') throw new TypeError('codeIntel.tokenize 需要字符串源码');
    const tStart = performance.now();
    const language = detectCodeLanguage(source, languageOrPath || 'auto');
    const lex = runtime.codeTokenize(source, language, maxTokens);
    const tLex = performance.now();

    let outline: CodeSymbolItem[] = [];
    if (language === 'html') outline = buildHtmlSymbolOutline(source, lex.tokens, lex.tagPairs);
    else if (language === 'css') outline = buildCssSymbolOutline(source, lex.tokens, lex.brackets);
    else if (language === 'javascript' || language === 'typescript') outline = buildJsSymbolOutline(source, lex.tokens, lex.brackets);
    const tOutline = performance.now();

    const diagnostics: CodeDiagnosticItem[] = [];
    let imports: string[] = [];
    let exportsList: string[] = [];
    let cppTags: number | null = null;
    let cppMaxDepth: number | null = null;
    let astNodes: number | null = null;
    let astElements: number | null = null;
    let astMaxDepth: number | null = null;
    let strictJsAst: boolean | null = null;
    let cssRules: number | null = null;

    if (language === 'html') {
      const scan = runtime.htmlTagScan(source);
      cppTags = scan.tags;
      cppMaxDepth = scan.maxDepth;
      const doc = parseHtmlAst(source, { fragment: isFragmentLike(source) });
      astNodes = doc.stats.nodes;
      astElements = doc.stats.elements;
      astMaxDepth = doc.stats.maxDepth;
      const htmlProblems = buildHtmlProblems({
        source,
        tagPairs: lex.tagPairs,
        unmatched: lex.unmatched,
        lineStarts: lex.lineStarts,
        parse5Diagnostics: doc.diagnostics,
        maxItems: 400,
      });
      diagnostics.push(...htmlProblems.items);
    } else if (language === 'javascript' || language === 'typescript') {
      const js = parseJsAst(source);
      imports = js.imports;
      exportsList = js.exports;
      strictJsAst = js.strictAst;
      for (const d of js.diagnostics.slice(0, 100)) {
        if (d.code === 'js-ast-fallback' && typeof d.col === 'number' && d.col > 10) {
          const posInfo = lineColFromLineStarts(lex.lineStarts, d.col, source.length);
          diagnostics.push({ line: posInfo.line, col: posInfo.col, message: `Acorn 语法容错（已回退词法符号）: ${d.message}`, severity: 'warning', source: 'node/acorn' });
        } else {
          diagnostics.push({ line: d.line || 1, col: Math.min(d.col || 1, 9999), message: d.message, severity: 'warning', source: 'node/acorn' });
        }
      }
    } else if (language === 'css') {
      const css = parseCssAst(source);
      cssRules = css.rules.length;
      for (const d of css.diagnostics.slice(0, 100)) {
        diagnostics.push({ line: d.line, col: d.col, message: d.message, severity: 'warning', source: 'postcss' });
      }
    } else if (language === 'json') {
      try {
        JSON.parse(source);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        let pos = -1;
        const pm = msg.match(/position\s+(\d+)/i);
        if (pm) pos = Number(pm[1]);
        const loc = lineColFromLineStarts(lex.lineStarts, pos >= 0 ? pos : 0, source.length);
        diagnostics.push({ line: loc.line, col: loc.col, message: msg, severity: 'error', source: 'v8-json' });
      }
    }

    // 未配对括号提示（上限 30 条避免超长列表）
    const uCount = Math.min(30, Math.floor(lex.unmatched.length / 2));
    for (let i = 0; i < uCount; i += 1) {
      const pos = lex.unmatched[i * 2];
      const kind = lex.unmatched[i * 2 + 1];
      if (language === 'html' && kind === 3) continue; // HTML 多余闭合标签已在 buildHtmlProblems 中作为 error 输出
      const loc = lineColFromLineStarts(lex.lineStarts, pos, source.length);
      diagnostics.push({
        line: loc.line,
        col: loc.col,
        message: kind === 3 ? '多余的闭合标签（未找到匹配的开始标签）' : '未配对的括号（字符串与注释内的括号已忽略）',
        severity: 'warning',
        source: 'rust-lexer',
      });
    }

    const utf8Valid = runtime.utf8Valid(source);
    if (!utf8Valid) diagnostics.push({ line: 1, col: 1, message: '源码不是合法 UTF-8 文本', severity: 'error', source: 'cpp-utf8' });

    return {
      ...lex,
      language,
      outline,
      diagnostics: diagnostics.slice(0, 400),
      imports,
      exports: exportsList,
      crossCheck: {
        rustTokens: lex.tokenCount,
        cppTags,
        cppMaxDepth,
        astNodes,
        astElements,
        astMaxDepth,
        strictJsAst,
        cssRules,
      },
      kernel: {
        nativeLayers: describeLayers(),
        lexMs: lex.elapsedMs,
        outlineMs: tOutline - tLex,
        astMs: performance.now() - tOutline,
        totalMs: performance.now() - tStart,
        node: process.version,
        utf8Valid,
      },
    };
  }

  function generateHtml(input: GenerateHtmlInput): KernelGenerateHtmlResult {
    if (!input || (typeof input.source !== 'string' && !input.root)) {
      throw new TypeError('codeAstGenerate 需要 source 或已编辑的 AST root');
    }
    const source = typeof input.source === 'string' ? input.source : '';
    const fragment = typeof input.fragment === 'boolean' ? input.fragment : isFragmentLike(source);
    const parsedRoot = input.root ?? parseHtmlAst(source, { fragment }).root;
    const dto = buildAstEmitDto(parsedRoot, source);
    const options: EmitHtmlOptions = input.options ?? {};
    const tEmit = performance.now();
    const emitted = runtime.emitHtmlAst(dto, JSON.stringify(options));
    const emitMs = performance.now() - tEmit;

    // 按生成代码起始偏移升序（同起点区间长的在前）排序，便于渲染层二分定位
    const mappings = [...emitted.mappings].sort((a, b) => a.start - b.start || b.end - a.end);

    const tVerify = performance.now();
    const genDoc = parseHtmlAst(emitted.code, { fragment });
    const sourceElements = countElements(parsedRoot);
    const generatedElements = genDoc.stats.elements;
    const roundTripOk = generatedElements === sourceElements;
    const verifyMs = performance.now() - tVerify;

    // Rust 对 C++ 生成的代码再次做词法扫描，供渲染层零计算直接着色
    const highlight = runtime.codeTokenize(emitted.code, 'html');
    return {
      code: emitted.code,
      mappings,
      verification: {
        roundTripOk,
        sourceElements,
        generatedElements,
        verifyDiagnostics: genDoc.diagnostics.length,
      },
      highlight,
      kernel: {
        engine: emitted.engine,
        emitMs,
        verifyMs,
        lexMs: highlight.elapsedMs,
        nativeLayers: describeLayers(),
      },
    };
  }

  function reemit(source: string, languageOrPath = 'auto', mode = 0) {
    if (typeof source !== 'string') throw new TypeError('reemit 需要源码字符串');
    const language = detectCodeLanguage(source, languageOrPath || 'auto');
    const lex = runtime.codeTokenize(source, language);
    const m = mode === 1 || mode === 2 ? mode : 0;
    const code = runtime.emitTokens(source, lex.tokens, m);
    return {
      code,
      tokensUsed: lex.tokenCount,
      truncated: lex.truncated,
      nativeLayers: describeLayers(),
    };
  }

  return { tokenize, generateHtml, reemit, runtime };
}

export type CodeIntelKernel = ReturnType<typeof createCodeIntelKernel>;
export { TOKEN_KIND };
