import { createNativeRuntime, type NativeRuntime } from '@web3d/native-bridge';
import {
  applyHtmlAstEdit, parseHtmlAst, type HtmlAstDocument, type HtmlAstEdit, type HtmlAstNode,
} from '@web3d/web-source-parser';

/** 跨 IPC 传输的 AST 载荷（Map 转为 node 数组，渲染进程重建索引）。 */
export interface KernelHtmlAstPayload {
  source: string;
  mode: 'html' | 'fragment';
  diagnostics: HtmlAstDocument['diagnostics'];
  stats: HtmlAstDocument['stats'];
  nodes: HtmlAstNode[];
  kernel: {
    rustNodes: number;
    cppTags: number;
    cppAttrs: number;
    cppMaxDepth: number;
    nativeLayers: string[];
    parseMs: number;
  };
}

export interface KernelHtmlAstEditResult {
  source: string;
  ast: KernelHtmlAstPayload;
  cppApplied: boolean;
  description: string;
  strategy: 'surgical' | 'reserialize';
}

function serializeAst(doc: HtmlAstDocument, kernel: KernelHtmlAstPayload['kernel']): KernelHtmlAstPayload {
  return {
    source: doc.source,
    mode: doc.mode,
    diagnostics: doc.diagnostics,
    stats: doc.stats,
    nodes: [...doc.index.values()],
    kernel,
  };
}

/**
 * Node.js + V8 内核：调度 Rust 结构索引、C++ 字节扫描/补丁与 WHATWG 树构建。
 * 底层生成全部留在原生 + Node 内核；渲染层只接收可序列化的 AST 载荷。
 */
export function createAstKernel(runtime: NativeRuntime = createNativeRuntime()) {
  function describeLayers(): string[] {
    return runtime.describe().filter((layer) => layer.loaded).map((layer) => `${layer.name}=${layer.version ?? '?'}`);
  }

  function parse(source: string, fragment = false): KernelHtmlAstPayload {
    const started = performance.now();
    const nativeIndex = runtime.htmlAstIndex(source);
    const nativeScan = runtime.htmlTagScan(source);
    const doc = parseHtmlAst(source, { fragment });
    return serializeAst(doc, {
      rustNodes: nativeIndex.stats.nodes,
      cppTags: nativeScan.tags,
      cppAttrs: nativeScan.attrs,
      cppMaxDepth: nativeScan.maxDepth,
      nativeLayers: describeLayers(),
      parseMs: performance.now() - started,
    });
  }

  function edit(source: string, editOp: HtmlAstEdit, fragment = false): KernelHtmlAstEditResult {
    const doc = parseHtmlAst(source, { fragment });
    const outcome = applyHtmlAstEdit(doc, editOp);
    const patches = outcome.patches;
    let patched = outcome.ast.source;
    let cppApplied = false;
    if (patches.length > 0) {
      try {
        const cppResult = runtime.applySourcePatches(source, patches);
        // 与内核语义结果一致时采用 C++ 字节级补丁，否则保留 Node 内核结果
        if (cppResult === patched) cppApplied = true;
      } catch {
        cppApplied = false;
      }
    }
    const nativeIndex = runtime.htmlAstIndex(patched);
    const nativeScan = runtime.htmlTagScan(patched);
    return {
      source: patched,
      ast: serializeAst(outcome.ast, {
        rustNodes: nativeIndex.stats.nodes,
        cppTags: nativeScan.tags,
        cppAttrs: nativeScan.attrs,
        cppMaxDepth: nativeScan.maxDepth,
        nativeLayers: describeLayers(),
        parseMs: 0,
      }),
      cppApplied,
      description: outcome.description,
      strategy: outcome.strategy,
    };
  }

  return { parse, edit, runtime };
}

export type AstKernel = ReturnType<typeof createAstKernel>;
