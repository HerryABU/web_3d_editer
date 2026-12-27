import type {
  AstSourceNodeLike, CodeLanguage, CodeSymbolItem, CodeTokenizeResult, EmitHtmlAstResult, EmitHtmlOptions,
} from '@web3d/native-bridge/code';
import {
  buildAstEmitDto, buildCssSymbolOutline, buildHtmlSymbolOutline, buildJsSymbolOutline,
  buildHtmlProblems, codeTokenizeFallback, detectCodeLanguage, emitHtmlAstFallback, emitTokensFallback,
  TOKEN_KIND, TOKEN_KIND_NAMES,
} from '@web3d/native-bridge/code';
import { parseHtmlAst } from '@web3d/web-source-parser';
import { currentDesktopBridge } from './desktop-bridge.ts';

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

export interface CodeIntelligence extends CodeTokenizeResult {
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

export interface GenerateCodeResult {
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

function toU32(value: unknown): Uint32Array {
  if (value instanceof Uint32Array) return value;
  return new Uint32Array((value as ArrayLike<number> | undefined) || []);
}

function normalizeIntel(raw: Record<string, unknown>): CodeIntelligence {
  return {
    ...(raw as unknown as CodeIntelligence),
    tokens: toU32(raw.tokens),
    lineStarts: toU32(raw.lineStarts),
    brackets: toU32(raw.brackets),
    unmatched: toU32(raw.unmatched),
    tagPairs: toU32(raw.tagPairs),
    folds: toU32(raw.folds),
    kindCounts: toU32(raw.kindCounts),
  };
}

function normalizeHighlight(raw: Record<string, unknown>): CodeTokenizeResult {
  const lex = normalizeIntel(raw);
  return {
    tokens: lex.tokens, lineStarts: lex.lineStarts, brackets: lex.brackets, unmatched: lex.unmatched,
    tagPairs: lex.tagPairs, folds: lex.folds, kindCounts: lex.kindCounts,
    tokenCount: Number(raw.tokenCount ?? lex.tokenCount), lineCount: Number(raw.lineCount ?? lex.lineCount),
    truncated: Boolean(raw.truncated), elapsedMs: Number(raw.elapsedMs ?? 0),
  };
}

function lineColOf(lineStarts: Uint32Array, pos: number): { line: number; col: number } {
  let lo = 0, hi = lineStarts.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lineStarts[mid] <= pos) lo = mid + 1;
    else hi = mid;
  }
  const line0 = Math.max(0, lo - 1);
  return { line: line0 + 1, col: pos - lineStarts[line0] + 1 };
}

function localTokenize(source: string, languageOrPath: string, maxTokens?: number): CodeIntelligence {
  const t0 = performance.now();
  const language = detectCodeLanguage(source, languageOrPath || 'auto');
  const lex = codeTokenizeFallback(source, language, maxTokens);
  const tLex = performance.now();
  const outline = language === 'html'
    ? buildHtmlSymbolOutline(source, lex.tokens, lex.tagPairs)
    : language === 'css'
      ? buildCssSymbolOutline(source, lex.tokens, lex.brackets)
      : language === 'json' ? [] : buildJsSymbolOutline(source, lex.tokens, lex.brackets);
  const tOutline = performance.now();
  let diagnostics: CodeDiagnosticItem[] = [];
  if (language === 'html') {
    const doc = parseHtmlAst(source, { fragment: !/<\s*(!doctype|html\b)/i.test(source) });
    diagnostics = buildHtmlProblems({
      source,
      tagPairs: lex.tagPairs,
      unmatched: lex.unmatched,
      lineStarts: lex.lineStarts,
      parse5Diagnostics: doc.diagnostics,
      maxItems: 400,
    }).items;
  } else {
    for (let i = 0; i < Math.min(30, lex.unmatched.length / 2); i += 1) {
      const pos = lex.unmatched[i * 2];
      const loc = lineColOf(lex.lineStarts, pos);
      diagnostics.push({
        line: loc.line, col: loc.col,
        message: '未配对的括号',
        severity: 'warning', source: 'token-fallback',
      });
    }
  }
  return {
    ...lex,
    language,
    outline,
    diagnostics,
    imports: [],
    exports: [],
    crossCheck: {
      rustTokens: lex.tokenCount, cppTags: null, cppMaxDepth: null,
      astNodes: null, astElements: null, astMaxDepth: null, strictJsAst: null, cssRules: null,
    },
    kernel: {
      nativeLayers: ['ts-fallback（浏览器）'],
      lexMs: lex.elapsedMs,
      outlineMs: tOutline - tLex,
      astMs: 0,
      totalMs: performance.now() - t0,
      node: 'browser',
      utf8Valid: true,
    },
  };
}

export async function tokenizeCodeClient(source: string, languageOrPath = 'auto', maxTokens?: number): Promise<CodeIntelligence> {
  const bridge = currentDesktopBridge();
  if (bridge?.codeTokenize) {
    try {
      const raw = await bridge.codeTokenize(source, languageOrPath, maxTokens) as Record<string, unknown> | null;
      if (raw && Array.isArray(raw.outline) && raw.tokens) return normalizeIntel(raw);
    } catch { /* 回退本地纯 TS */ }
  }
  return localTokenize(source, languageOrPath, maxTokens);
}

export interface GenerateCodeInput {
  source: string;
  root?: AstSourceNodeLike | null;
  fragment?: boolean;
  options?: EmitHtmlOptions;
}

export async function generateHtmlCodeClient(input: GenerateCodeInput): Promise<GenerateCodeResult> {
  const fragment = input.fragment ?? !/<!doctype\s+html|<html\b/i.test(input.source.slice(0, 2000));
  const bridge = currentDesktopBridge();
  if (bridge?.codeAstGenerate) {
    try {
      const raw = await bridge.codeAstGenerate({
        source: input.source,
        root: input.root || undefined,
        fragment,
        options: input.options || {},
      }) as Record<string, unknown> | null;
      if (raw && typeof raw.code === 'string' && raw.highlight && raw.verification) {
        return {
          ...(raw as unknown as GenerateCodeResult),
          mappings: Array.isArray(raw.mappings) ? raw.mappings : [],
          highlight: normalizeHighlight(raw.highlight as Record<string, unknown>),
        };
      }
    } catch { /* 回退本地 */ }
  }
  const doc = parseHtmlAst(input.source, { fragment });
  const root = input.root || doc.root;
  const dto = buildAstEmitDto(root, input.source);
  const opts = input.options || {};
  const t0 = performance.now();
  const emitted: EmitHtmlAstResult = emitHtmlAstFallback(dto, JSON.stringify(opts));
  const emitMs = performance.now() - t0;
  const genDoc = parseHtmlAst(emitted.code, { fragment });
  let sourceElements = 0;
  const stack = [root as AstSourceNodeLike];
  while (stack.length) {
    const n = stack.pop()!;
    if (n.kind === 'element') sourceElements += 1;
    for (const c of n.children || []) stack.push(c);
  }
  const hl = codeTokenizeFallback(emitted.code, 'html');
  return {
    code: emitted.code,
    mappings: [...emitted.mappings].sort((a, b) => a.start - b.start || b.end - a.end),
    verification: {
      roundTripOk: genDoc.stats.elements === sourceElements,
      sourceElements,
      generatedElements: genDoc.stats.elements,
      verifyDiagnostics: genDoc.diagnostics.length,
    },
    highlight: hl,
    kernel: {
      engine: emitted.engine,
      emitMs,
      verifyMs: 0,
      lexMs: hl.elapsedMs,
      nativeLayers: ['ts-fallback（浏览器）'],
    },
  };
}

export async function reemitCodeClient(source: string, languageOrPath: string, mode: number): Promise<{ code: string; engine: string }> {
  const bridge = currentDesktopBridge();
  if (bridge?.codeTokenReemit) {
    try {
      const r = await bridge.codeTokenReemit(source, languageOrPath, mode) as { code: string; nativeLayers?: string[] } | null;
      if (r && typeof r.code === 'string') return { code: r.code, engine: (r.nativeLayers || []).join(' + ') || 'cpp-tokens' };
    } catch { /* 回退 */ }
  }
  const lang = detectCodeLanguage(source, languageOrPath || 'auto');
  const lex = codeTokenizeFallback(source, lang);
  return { code: emitTokensFallback(source, lex.tokens, mode), engine: 'ts-token-fallback' };
}

export { TOKEN_KIND, TOKEN_KIND_NAMES };
