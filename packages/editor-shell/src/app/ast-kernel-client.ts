import {
  applyHtmlAstEdit, parseHtmlAst, type HtmlAstDocument, type HtmlAstEdit, type HtmlAstNode,
} from '@web3d/web-source-parser';
import { currentDesktopBridge } from './desktop-bridge.ts';

export interface KernelAstPayload {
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

export interface KernelEditResult {
  ast: HtmlAstDocument;
  source: string;
  cppApplied: boolean;
  description: string;
  strategy: 'surgical' | 'reserialize';
  kernel?: KernelAstPayload['kernel'];
}

function hydrate(payload: KernelAstPayload): HtmlAstDocument {
  const byId = new Map(payload.nodes.map((node) => [node.id, node]));
  const root = byId.get('n0') || payload.nodes[0];
  if (!root) return parseHtmlAst(payload.source, { fragment: payload.mode === 'fragment' });
  const doc: HtmlAstDocument = {
    source: payload.source,
    root,
    index: byId,
    diagnostics: payload.diagnostics,
    stats: payload.stats,
    mode: payload.mode,
  };
  (doc as HtmlAstDocument & { kernel?: KernelAstPayload['kernel'] }).kernel = payload.kernel;
  return doc;
}

export function astKernelBadge(doc: HtmlAstDocument): string {
  const kernel = (doc as HtmlAstDocument & { kernel?: KernelAstPayload['kernel'] }).kernel;
  if (!kernel) return 'TS 内核（浏览器）';
  return `Rust ${kernel.rustNodes} 节点 · C++ ${kernel.cppTags} 标签/${kernel.cppAttrs} 属性 · ${kernel.nativeLayers.join(' + ')}`;
}

/** 渲染进程优先使用 Rust/C++/Node 三层原生内核；不可用时透明回退到同构 TS 内核。 */
export async function parseHtmlAstKernel(source: string, fragment = false): Promise<HtmlAstDocument> {
  const bridge = currentDesktopBridge();
  if (bridge?.parseHtmlAst) {
    try {
      const payload = await bridge.parseHtmlAst(source, fragment) as KernelAstPayload | null;
      if (payload?.nodes?.length) return hydrate(payload);
    } catch { /* 回退本地内核 */ }
  }
  return parseHtmlAst(source, { fragment });
}

export async function editHtmlAstKernel(
  source: string,
  edit: HtmlAstEdit,
  fragment = false,
): Promise<KernelEditResult> {
  const bridge = currentDesktopBridge();
  if (bridge?.editHtmlAst) {
    try {
      const result = await bridge.editHtmlAst(source, edit, fragment) as {
        ast: KernelAstPayload; source: string; cppApplied: boolean; description: string; strategy: 'surgical' | 'reserialize';
      } | null;
      if (result?.ast?.nodes?.length) {
        return {
          ast: hydrate(result.ast),
          source: result.source,
          cppApplied: result.cppApplied,
          description: result.description,
          strategy: result.strategy,
          kernel: result.ast.kernel,
        };
      }
    } catch { /* 回退本地内核 */ }
  }
  const local = parseHtmlAst(source, { fragment });
  const outcome = applyHtmlAstEdit(local, edit);
  return {
    ast: outcome.ast,
    source: outcome.ast.source,
    cppApplied: false,
    description: outcome.description,
    strategy: outcome.strategy,
  };
}

/** 拉取外源 HTML：桌面壳走主进程 net.fetch（无 CORS），浏览器走 fetch。 */
export async function fetchExternalHtml(url: string): Promise<{ html: string; finalUrl: string; bytes: number }> {
  const bridge = currentDesktopBridge();
  if (bridge?.fetchUrlHtml) {
    const result = await bridge.fetchUrlHtml(url);
    if (result) return { html: result.html, finalUrl: result.finalUrl, bytes: result.bytes };
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const html = await response.text();
  return { html, finalUrl: response.url || url, bytes: html.length };
}
