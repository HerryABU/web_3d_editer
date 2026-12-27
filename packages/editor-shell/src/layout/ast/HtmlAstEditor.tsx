import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectDocument, SourceFile } from '@web3d/project-model';
import {
  importThirdPartyHtml, type HtmlAstDocument, type HtmlAstEdit, type ThirdPartyHtmlAsset, type ThirdPartyHtmlImport,
} from '@web3d/web-source-parser';
import { astKernelBadge, editHtmlAstKernel, fetchExternalHtml, parseHtmlAstKernel } from '../../app/ast-kernel-client.ts';
import { downloadFile } from '../../app/download.ts';
import { projectFromThirdPartyHtml } from '../../app/third-party-import.ts';
import { AstTree } from './ast-tree.tsx';
import { NodeInspector } from './node-inspector.tsx';

export interface HtmlAstEditorProps {
  project: ProjectDocument;
  onChangeSourceFiles: (files: SourceFile[]) => void;
  onLoadProject: (project: ProjectDocument) => void;
  onLog: (text: string, level?: 'info' | 'error') => void;
}

const PREVIEW_LIMIT = 1_500_000;
const TEXTAREA_LIMIT = 400_000;

function isFragmentHtml(source: string): boolean {
  return !/<\s*(!doctype|html\b)/i.test(source);
}

function pathLabel(path: string): string {
  return path.split('/').pop() || path;
}

/** 第三方 HTML / DOM 抓取 → Rust/C++/Node AST 内核 → 可编辑节点 → 画布与源码。 */
export function HtmlAstEditor(props: HtmlAstEditorProps) {
  const [files, setFiles] = useState<SourceFile[]>(() => props.project.sourceFiles?.length
    ? props.project.sourceFiles
    : [{ path: 'index.html', content: '<!DOCTYPE html>\n<html lang="zh-CN"><head><meta charset="UTF-8"><title>空白页</title></head><body><div id="app"></div></body></html>' }]);
  const [activePath, setActivePath] = useState<string>(() => props.project.sourceFiles?.[0]?.path || 'index.html');
  const [doc, setDoc] = useState<HtmlAstDocument | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [imported, setImported] = useState<ThirdPartyHtmlImport | null>(null);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState('');
  const [domText, setDomText] = useState('');
  const [showDomPaste, setShowDomPaste] = useState(false);
  const [fullSource, setFullSource] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dirInputRef = useRef<HTMLInputElement | null>(null);
  const activeFile = files.find((file) => file.path === activePath) || files[0] || null;
  const activeContent = activeFile?.content || '';
  const isHtml = /\.html?$/i.test(activeFile?.path || '');

  useEffect(() => {
    if (props.project.sourceFiles?.length && props.project.sourceFiles !== files) {
      setFiles(props.project.sourceFiles);
    }
  }, [props.project.sourceFiles]);

  const rebuild = useCallback(async (source: string, fragment: boolean) => {
    setBusy(true);
    try {
      const parsed = await parseHtmlAstKernel(source, fragment);
      setDoc(parsed);
      setSelectedId((prev) => (prev && parsed.index.has(prev) ? prev : parsed.root.children[0]?.id || null));
    } catch (err) {
      props.onLog(`AST 解析失败: ${String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  }, [props.onLog]);

  useEffect(() => {
    if (!isHtml) { setDoc(null); return; }
    void rebuild(activeContent, isFragmentHtml(activeContent));
  }, [activePath, activeContent, isHtml, rebuild]);

  const commitFiles = (next: SourceFile[]) => {
    setFiles(next);
    props.onChangeSourceFiles(next);
  };

  const applyAstEdit = async (edit: HtmlAstEdit) => {
    if (!doc) return;
    setBusy(true);
    try {
      const result = await editHtmlAstKernel(doc.source, edit, doc.mode === 'fragment');
      setDoc(result.ast);
      const next = files.map((file) => (file.path === activePath ? { ...file, content: result.source } : file));
      commitFiles(next);
      setSelectedId(result.ast.index.has(selectedId || '') ? selectedId : result.ast.root.children[0]?.id || null);
      props.onLog(`AST 编辑：${result.description}（${result.cppApplied ? 'C++ 补丁 + ' : ''}${astKernelBadge(result.ast)}）`);
    } catch (err) {
      props.onLog(`AST 编辑失败: ${String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFiles = async (list: FileList | null, fromDir = false) => {
    if (!list || list.length === 0) return;
    setBusy(true);
    try {
      const assets: ThirdPartyHtmlAsset[] = [];
      for (const file of Array.from(list)) {
        const rel = fromDir
          ? (file.webkitRelativePath || file.name).replace(/^[^/]+\//, '')
          : file.name;
        if (/\.(html?|css|m?js|json|txt|svg|xml|vue)$/i.test(rel) && file.size <= 30 * 1024 * 1024) {
          assets.push({ path: rel.replace(/\\/g, '/'), content: await file.text() });
        }
      }
      if (assets.length === 0) throw new Error('未找到 HTML/CSS/JS 文件');
      const result = importThirdPartyHtml(assets);
      setImported(result);
      const next = result.files.map((file) => ({ path: file.path, content: file.content }));
      commitFiles(next);
      setActivePath(result.entryPath);
      const parsed = await parseHtmlAstKernel(result.ast.source, result.ast.mode === 'fragment');
      setDoc(parsed);
      setSelectedId(parsed.root.children[0]?.id || null);
      props.onLog(`第三方 HTML 导入：${result.entryPath} · ${result.stats.htmlNodes} AST 节点 · ${result.editableBlocks.length} 可编辑块 · ${result.stats.parseMs.toFixed(0)} ms · 原生 ${astKernelBadge(parsed)}`);
      for (const d of parsed.diagnostics.slice(0, 3)) props.onLog(`AST 容错：${d.code}（行 ${d.line}）`);
    } catch (err) {
      props.onLog(`导入失败: ${String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePasteDom = async () => {
    const source = domText.trim();
    if (!source) return;
    setBusy(true);
    try {
      const asset: ThirdPartyHtmlAsset = { path: 'dom-capture.html', content: source };
      const result = importThirdPartyHtml([asset], { fragment: isFragmentHtml(source) });
      setImported(result);
      commitFiles([{ path: asset.path, content: source }]);
      setActivePath(asset.path);
      const parsed = await parseHtmlAstKernel(source, result.ast.mode === 'fragment');
      setDoc(parsed);
      setSelectedId(parsed.root.children[0]?.id || null);
      props.onLog(`DOM 抓取内容已 AST 化：${parsed.stats.nodes} 节点 · ${parsed.stats.maxDepth} 层 · ${astKernelBadge(parsed)}`);
    } catch (err) {
      props.onLog(`DOM 解析失败: ${String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFetchUrl = async () => {
    const target = url.trim();
    if (!target) return;
    setBusy(true);
    try {
      const fetched = await fetchExternalHtml(target);
      setUrl(fetched.finalUrl);
      const asset: ThirdPartyHtmlAsset = { path: `remote-${new URL(fetched.finalUrl).hostname}.html`, content: fetched.html };
      const result = importThirdPartyHtml([asset], { fragment: isFragmentHtml(fetched.html) });
      setImported(result);
      commitFiles([{ path: asset.path, content: fetched.html }]);
      setActivePath(asset.path);
      const parsed = await parseHtmlAstKernel(fetched.html, result.ast.mode === 'fragment');
      setDoc(parsed);
      setSelectedId(parsed.root.children[0]?.id || null);
      props.onLog(`已拉取外源 DOM：${fetched.finalUrl} · ${(fetched.bytes / 1024).toFixed(1)} KB · ${parsed.stats.nodes} AST 节点`);
    } catch (err) {
      props.onLog(`拉取 URL 失败: ${String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMapToCanvas = () => {
    if (!doc) return;
    const result = imported && imported.ast.source === doc.source
      ? imported
      : importThirdPartyHtml([{ path: activePath, content: doc.source }], { fragment: doc.mode === 'fragment' });
    const mapped = projectFromThirdPartyHtml(result, { framework: props.project.framework, engine: props.project.scene.engine });
    props.onLoadProject(mapped);
    props.onLog(`已映射到 16:9 画布：${mapped.pages.length} 页 / ${mapped.pages.reduce((n, p) => n + p.blocks.length, 0)} 个可编辑块，原始源码同步保留`);
  };

  const selectedNode = doc && selectedId ? doc.index.get(selectedId) || null : null;
  const previewHtml = useMemo(() => {
    if (!isHtml || activeContent.length > PREVIEW_LIMIT) return null;
    return activeContent;
  }, [activeContent, isHtml]);

  return (
    <div className="ast-editor" data-ast-editor>
      <div className="ast-toolbar">
        <input ref={fileInputRef} type="file" multiple accept=".html,.htm,.css,.js,.mjs,.json,.svg" hidden
          data-ast-file-input onChange={(e) => { void handleFiles(e.target.files); e.target.value = ''; }} />
        <input ref={dirInputRef} type="file" multiple hidden {...({ webkitdirectory: '' } as Record<string, string>)}
          data-ast-dir-input onChange={(e) => { void handleFiles(e.target.files, true); e.target.value = ''; }} />
        <button type="button" data-ast-import-file disabled={busy} onClick={() => fileInputRef.current?.click()}>导入 HTML / 多文件</button>
        <button type="button" data-ast-import-dir disabled={busy} onClick={() => dirInputRef.current?.click()}>导入目录</button>
        <button type="button" data-ast-toggle-paste onClick={() => setShowDomPaste((v) => !v)}>{showDomPaste ? '收起 DOM 抓取' : '粘贴 DOM / URL 拉取'}</button>
        <button type="button" data-ast-map-canvas disabled={!doc} onClick={handleMapToCanvas}>映射到 16:9 画布</button>
        <button type="button" data-ast-export-json disabled={!doc} onClick={() => {
          if (!doc) return;
          downloadFile(`${activePath}.ast.json`, JSON.stringify({ source: doc.source, nodes: [...doc.index.values()], diagnostics: doc.diagnostics }, null, 2), 'application/json');
          props.onLog(`已导出 AST JSON（${doc.stats.nodes} 节点）`);
        }}>导出 AST JSON</button>
      </div>

      {showDomPaste && (
        <div className="ast-dom-bar">
          <div className="ast-field-row">
            <input data-ast-url placeholder="https://example.com/page.html" value={url} onChange={(e) => setUrl(e.target.value)} />
            <button type="button" data-ast-fetch-url disabled={busy || !url.trim()} onClick={() => void handleFetchUrl()}>主进程拉取 DOM</button>
          </div>
          <div className="ast-field-row">
            <textarea data-ast-dom-paste rows={3} placeholder="粘贴 document.documentElement.outerHTML 或任意 DOM 片段…" value={domText} onChange={(e) => setDomText(e.target.value)} />
            <button type="button" data-ast-parse-dom disabled={busy || !domText.trim()} onClick={() => void handlePasteDom()}>AST 化 DOM</button>
          </div>
        </div>
      )}

      <div className="ast-status" data-ast-status>
        {doc ? (
          <>
            <span>{astKernelBadge(doc)}</span>
            <span>·</span>
            <span>{doc.stats.nodes} 节点 / {doc.stats.maxDepth} 层 / {(doc.stats.bytes / 1024).toFixed(1)} KB / {doc.stats.parseMs.toFixed(0)} ms</span>
            {doc.diagnostics.length > 0 && <span className="ast-warn">· 容错提示 {doc.diagnostics.length}</span>}
            {imported?.stats.truncatedBlocks && <span className="ast-warn">· 画布块抽取已限制在 {imported.editableBlocks.length} 个</span>}
          </>
        ) : <span>选择 .html 文件以启用 AST 内核</span>}
      </div>

      <div className="ast-body">
        <section className="ast-pane ast-pane-tree">
          {doc ? <AstTree doc={doc} selectedId={selectedId} onSelect={setSelectedId} /> : <div className="ast-empty">无 HTML AST</div>}
        </section>
        <section className="ast-pane ast-pane-inspector">
          <NodeInspector node={selectedNode} onEdit={(edit) => void applyAstEdit(edit)} />
        </section>
        <section className="ast-pane ast-pane-source">
          <div className="ast-files">
            {files.map((file) => (
              <button key={file.path} type="button" className={activePath === file.path ? 'active' : ''} data-ast-file={file.path} onClick={() => setActivePath(file.path)}>{pathLabel(file.path)}</button>
            ))}
          </div>
          <div className="ast-source-head">
            <strong>原始源码 · {activePath}</strong>
            <span>{(activeContent.length / 1024).toFixed(1)} KB</span>
            {activeContent.length > TEXTAREA_LIMIT && (
              <button type="button" onClick={() => setFullSource((v) => !v)}>{fullSource ? '仅显示摘要' : '加载完整源码'}</button>
            )}
          </div>
          <textarea
            className="ast-source"
            data-ast-source
            spellCheck={false}
            value={fullSource || activeContent.length <= TEXTAREA_LIMIT ? activeContent : activeContent.slice(0, TEXTAREA_LIMIT) + '\n\n/* 大文件已省略显示，AST 内核仍处理全文；点「加载完整源码」查看 */'}
            onChange={(e) => {
              if (!activeFile) return;
              const next = files.map((file) => (file.path === activePath ? { ...file, content: e.target.value } : file));
              setFiles(next);
              props.onChangeSourceFiles(next);
            }}
            onBlur={() => { if (isHtml) void rebuild(activeContent, isFragmentHtml(activeContent)); }}
          />
        </section>
        <section className="ast-pane ast-pane-preview">
          <div className="ast-source-head"><strong>实时预览</strong></div>
          {previewHtml ? (
            <iframe className="ast-preview" data-ast-preview title="第三方 HTML 预览" srcDoc={previewHtml} />
          ) : (
            <div className="ast-empty">{isHtml ? '文件超过 1.5 MB，跳过内嵌预览以保持界面流畅' : '非 HTML 资源文件（随项目源码保留）'}</div>
          )}
        </section>
      </div>
    </div>
  );
}
