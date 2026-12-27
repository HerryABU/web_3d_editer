import type {
  AstSourceNodeLike, CodeLanguage, CodeSymbolItem, CodeTokenizeResult, EmitHtmlAstResult, EmitHtmlOptions,
} from '@web3d/native-bridge/code';
import {
  buildAstEmitDto, buildCssSymbolOutline, buildHtmlSymbolOutline, buildJsSymbolOutline,
  buildHtmlProblems, codeTokenizeFallback, detectCodeLanguage, emitHtmlAstFallback, emitTokensFallback,
  TOKEN_KIND, TOKEN_KIND_NAMES,
} from '@web3d/native-bridge/code';
import { getBrowserWasmRuntime, type WasmRuntime } from '@web3d/native-bridge/wasm';
import { parseHtmlAst } from '@web3d/web-source-parser';
import { currentDesktopBridge } from './desktop-bridge.ts';
import { getKernelModeState, resolveServerBaseUrl } from './kernel-mode.ts';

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
    executionMode?: string;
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
    executionMode?: string;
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

function countNodesDeep(root: AstSourceNodeLike): { nodes: number; elements: number; maxDepth: number } {
  let nodes = 0, elements = 0, maxDepth = 0;
  const stack: Array<{ n: AstSourceNodeLike; depth: number }> = [{ n: root, depth: 0 }];
  while (stack.length) {
    const { n, depth } = stack.pop()!;
    nodes += 1;
    if (depth > maxDepth) maxDepth = depth;
    if (n.kind === 'element') elements += 1;
    const kids = [...(n.templateChildren || []), ...(n.children || [])];
    for (const c of kids) stack.push({ n: c, depth: depth + 1 });
  }
  return { nodes, elements, maxDepth };
}

interface LocalComposeOptions {
  layerLabels: string[];
  nodeLabel: string;
  executionModeLabel: string;
  tagScanFn?: ((source: string) => { tags: number; maxDepth: number }) | null;
}

/** 上层 AST 交叉校验与符号/诊断组装：底层词法由调用方注入（TS 回退或 Rust WASM），上层规则三端一致。 */
function composeIntelligenceFromLex(
  source: string,
  languageOrPath: string,
  maxTokens: number | undefined,
  runLex: () => CodeTokenizeResult,
  opts: LocalComposeOptions,
): CodeIntelligence {
  const t0 = performance.now();
  const language = detectCodeLanguage(source, languageOrPath || 'auto');
  const lex = runLex();
  const tLex = performance.now();
  const outline = language === 'html'
    ? buildHtmlSymbolOutline(source, lex.tokens, lex.tagPairs)
    : language === 'css'
      ? buildCssSymbolOutline(source, lex.tokens, lex.brackets)
      : language === 'json' ? [] : buildJsSymbolOutline(source, lex.tokens, lex.brackets);
  const tOutline = performance.now();
  const diagnostics: CodeDiagnosticItem[] = [];
  let astNodes: number | null = null, astElements: number | null = null, astMaxDepth: number | null = null;
  let cppTags: number | null = null, cppMaxDepth: number | null = null;
  if (language === 'html') {
    const doc = parseHtmlAst(source, { fragment: !/<\s*(!doctype|html\b)/i.test(source) });
    astNodes = doc.stats.nodes;
    astElements = doc.stats.elements;
    astMaxDepth = doc.stats.maxDepth;
    if (opts.tagScanFn) {
      try {
        const scan = opts.tagScanFn(source);
        cppTags = scan.tags;
        cppMaxDepth = scan.maxDepth;
      } catch { /* 扫描交叉校验可选 */ }
    }
    diagnostics.push(...buildHtmlProblems({
      source,
      tagPairs: lex.tagPairs,
      unmatched: lex.unmatched,
      lineStarts: lex.lineStarts,
      parse5Diagnostics: doc.diagnostics,
      maxItems: 400,
    }).items);
  } else {
    for (let i = 0; i < Math.min(30, lex.unmatched.length / 2); i += 1) {
      const pos = lex.unmatched[i * 2];
      const loc = lineColOf(lex.lineStarts, pos);
      diagnostics.push({
        line: loc.line, col: loc.col,
        message: '未配对的括号',
        severity: 'warning', source: 'token-lexer',
      });
    }
  }
  return {
    ...lex,
    language,
    outline,
    diagnostics: diagnostics.slice(0, 400),
    imports: [],
    exports: [],
    crossCheck: {
      rustTokens: lex.tokenCount, cppTags, cppMaxDepth,
      astNodes, astElements, astMaxDepth, strictJsAst: null, cssRules: null,
    },
    kernel: {
      nativeLayers: opts.layerLabels,
      lexMs: lex.elapsedMs,
      outlineMs: tOutline - tLex,
      astMs: performance.now() - tOutline,
      totalMs: performance.now() - t0,
      node: opts.nodeLabel,
      utf8Valid: true,
      executionMode: opts.executionModeLabel,
    },
  };
}

function localTokenize(source: string, languageOrPath: string, maxTokens: number | undefined, mode: string, reasonLabel = 'ts-fallback（浏览器）'): CodeIntelligence {
  return composeIntelligenceFromLex(
    source, languageOrPath, maxTokens,
    () => codeTokenizeFallback(source, detectCodeLanguage(source, languageOrPath || 'auto'), maxTokens),
    { layerLabels: [reasonLabel], nodeLabel: 'browser', executionModeLabel: mode },
  );
}

interface ComposeGenerateOptions {
  engineName: string;
  layerLabels: string[];
  executionModeLabel: string;
}

function composeGenerateFromPrimitives(
  input: GenerateCodeInput,
  emitFn: (dtoJson: string, optionsJson: string) => EmitHtmlAstResult,
  lexFn: (code: string) => CodeTokenizeResult,
  opts: ComposeGenerateOptions,
): GenerateCodeResult {
  const fragment = input.fragment ?? !/<!doctype\s+html|<html\b/i.test(input.source.slice(0, 2000));
  const root = input.root || parseHtmlAst(input.source, { fragment }).root;
  const dto = buildAstEmitDto(root, input.source);
  const optsJson = JSON.stringify(input.options || {});
  const t0 = performance.now();
  const emitted = emitFn(dto, optsJson);
  const emitMs = performance.now() - t0;
  const genDoc = parseHtmlAst(emitted.code, { fragment });
  const counts = countNodesDeep(root);
  const tLexStart = performance.now();
  const hl = lexFn(emitted.code);
  const lexMs = performance.now() - tLexStart;
  return {
    code: emitted.code,
    mappings: [...emitted.mappings].sort((a, b) => a.start - b.start || b.end - a.end),
    verification: {
      roundTripOk: genDoc.stats.elements === counts.elements,
      sourceElements: counts.elements,
      generatedElements: genDoc.stats.elements,
      verifyDiagnostics: genDoc.diagnostics.length,
    },
    highlight: hl,
    kernel: {
      engine: emitted.engine || opts.engineName,
      emitMs,
      verifyMs: 0,
      lexMs,
      nativeLayers: opts.layerLabels,
      executionMode: opts.executionModeLabel,
    },
  };
}

async function postServerJson<T>(path: string, body: unknown): Promise<T> {
  const base = resolveServerBaseUrl().replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`服务器接口 HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function localGenerateFallback(input: GenerateCodeInput, fragment: boolean, mode: string, tagLabel: string): GenerateCodeResult {
  return composeGenerateFromPrimitives(
    { ...input, fragment },
    (dtoJson, optionsJson) => emitHtmlAstFallback(dtoJson, optionsJson),
    (code) => codeTokenizeFallback(code, 'html'),
    { engineName: 'ts-token-fallback', layerLabels: [tagLabel], executionModeLabel: mode },
  );
}

export async function tokenizeCodeClient(source: string, languageOrPath = 'auto', maxTokens?: number): Promise<CodeIntelligence> {
  const mode = getKernelModeState().mode;

  if (mode === 'server-client-wasm') {
    // 服务器模式 · 用户处理模式：浏览器本地加载 Rust WASM + C++ WASM 计算，源码不发给服务器
    try {
      const wasmRt: WasmRuntime = await getBrowserWasmRuntime(resolveServerBaseUrl);
      return composeIntelligenceFromLex(
        source, languageOrPath, maxTokens,
        () => wasmRt.codeTokenize(source, detectCodeLanguage(source, languageOrPath || 'auto'), maxTokens),
        {
          layerLabels: wasmRt.describe().map((d) => d.name + '=' + (d.version || 'wasm')),
          nodeLabel: 'browser-wasm',
          executionModeLabel: 'server-client-wasm',
          tagScanFn: (s) => wasmRt.htmlTagScan(s),
        },
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return localTokenize(source, languageOrPath, maxTokens, mode, 'ts-fallback（WASM 加载失败: ' + msg + '）');
    }
  }

  if (mode === 'server-server-native') {
    // 服务器模式 · 服务器处理模式：HTTP 请求服务器，由服务器非 WASM 原生 .node 内核计算
    try {
      const raw = await postServerJson<Record<string, unknown>>('/api/kernel/tokenize', { source, languageOrPath, maxTokens });
      if (raw && raw.tokens) {
        const intel = normalizeIntel(raw);
        intel.kernel.executionMode = 'server-server-native';
        return intel;
      }
    } catch { /* 网络失败时回退本地 */ }
    return localTokenize(source, languageOrPath, maxTokens, mode, 'ts-fallback（服务器连接失败）');
  }

  // 桌面模式：本机 IPC 非 WASM 原生 .node 内核
  const bridge = currentDesktopBridge();
  if (bridge?.codeTokenize) {
    try {
      const raw = await bridge.codeTokenize(source, languageOrPath, maxTokens) as Record<string, unknown> | null;
      if (raw && Array.isArray(raw.outline) && raw.tokens) {
        const intel = normalizeIntel(raw);
        intel.kernel.executionMode = 'desktop-native';
        return intel;
      }
    } catch { /* 回退本地纯 TS */ }
  }
  return localTokenize(source, languageOrPath, maxTokens, mode);
}

export interface GenerateCodeInput {
  source: string;
  root?: AstSourceNodeLike | null;
  fragment?: boolean;
  options?: EmitHtmlOptions;
}

export async function generateHtmlCodeClient(input: GenerateCodeInput): Promise<GenerateCodeResult> {
  const mode = getKernelModeState().mode;
  const fragment = input.fragment ?? !/<!doctype\s+html|<html\b/i.test(input.source.slice(0, 2000));

  if (mode === 'server-client-wasm') {
    try {
      const wasmRt = await getBrowserWasmRuntime(resolveServerBaseUrl);
      return composeGenerateFromPrimitives(
        input,
        (dtoJson, optionsJson) => wasmRt.emitHtmlAst(dtoJson, optionsJson),
        (code) => wasmRt.codeTokenize(code, 'html'),
        {
          engineName: 'cpp-wasm',
          layerLabels: wasmRt.describe().map((d) => d.name + '=' + (d.version || 'wasm')),
          executionModeLabel: 'server-client-wasm',
        },
      );
    } catch {
      return localGenerateFallback(input, fragment, mode, 'ts-fallback（WASM 生成失败）');
    }
  }

  if (mode === 'server-server-native') {
    try {
      const raw = await postServerJson<Record<string, unknown>>('/api/kernel/generate', {
        source: input.source,
        root: input.root || undefined,
        fragment,
        options: input.options || {},
      });
      if (raw && typeof raw.code === 'string' && raw.highlight && raw.verification) {
        const kernelInfo = (raw.kernel || {}) as Record<string, unknown>;
        return {
          ...(raw as unknown as GenerateCodeResult),
          mappings: Array.isArray(raw.mappings) ? raw.mappings : [],
          highlight: normalizeHighlight(raw.highlight as Record<string, unknown>),
          kernel: { ...kernelInfo, executionMode: 'server-server-native' } as GenerateCodeResult['kernel'],
        };
      }
    } catch { /* 回退本地 */ }
    return localGenerateFallback(input, fragment, mode, 'ts-fallback（服务器连接失败）');
  }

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
        const kernelInfo = (raw.kernel || {}) as Record<string, unknown>;
        return {
          ...(raw as unknown as GenerateCodeResult),
          mappings: Array.isArray(raw.mappings) ? raw.mappings : [],
          highlight: normalizeHighlight(raw.highlight as Record<string, unknown>),
          kernel: { ...kernelInfo, executionMode: 'desktop-native' } as GenerateCodeResult['kernel'],
        };
      }
    } catch { /* 回退本地 */ }
  }
  return localGenerateFallback(input, fragment, mode, 'ts-fallback（浏览器）');
}

export async function reemitCodeClient(source: string, languageOrPath: string, mode: number): Promise<{ code: string; engine: string; nativeLayers?: string[] }> {
  const currentMode = getKernelModeState().mode;
  if (currentMode === 'server-client-wasm') {
    try {
      const wasmRt = await getBrowserWasmRuntime(resolveServerBaseUrl);
      const lang = detectCodeLanguage(source, languageOrPath || 'auto');
      const lex = wasmRt.codeTokenize(source, lang);
      const code = wasmRt.emitTokens(source, lex.tokens, mode);
      return { code, engine: 'cpp-wasm', nativeLayers: wasmRt.describe().map((d) => d.name) };
    } catch { /* 回退 */ }
  }
  if (currentMode === 'server-server-native') {
    try {
      const r = await postServerJson<{ code: string; nativeLayers?: string[] }>('/api/kernel/reemit', { source, languageOrPath, mode });
      if (r && typeof r.code === 'string') return { code: r.code, engine: 'server-native-cpp', nativeLayers: r.nativeLayers };
    } catch { /* 回退 */ }
  }
  if (currentMode === 'desktop-native') {
    const bridge = currentDesktopBridge();
    if (bridge?.codeTokenReemit) {
      try {
        const r = await bridge.codeTokenReemit(source, languageOrPath, mode) as { code: string; nativeLayers?: string[] } | null;
        if (r && typeof r.code === 'string') return { code: r.code, engine: (r.nativeLayers || []).join(' + ') || 'cpp-tokens', nativeLayers: r.nativeLayers };
      } catch { /* 回退 */ }
    }
  }
  const lang = detectCodeLanguage(source, languageOrPath || 'auto');
  const lex = codeTokenizeFallback(source, lang);
  return { code: emitTokensFallback(source, lex.tokens, mode), engine: 'ts-token-fallback' };
}

export { TOKEN_KIND, TOKEN_KIND_NAMES };
