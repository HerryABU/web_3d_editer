import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { buildAiPromptBundle, DEFAULT_SYSTEM_PROMPT, generateOfflineProject } from '@web3d/ai-generation';
import { buildZip } from '@web3d/project-codegen';
import { parseWebSourceBundle } from '@web3d/web-source-parser';
import type { ProjectDocument, SourceFile, UiFramework } from '@web3d/project-model';
import { TOKEN_KIND_NAMES } from '@web3d/native-bridge/code';
import { currentDesktopBridge, type DesktopCompileResultLike } from '../../app/desktop-bridge.ts';
import { downloadBytes } from '../../app/download.ts';
import { tokenizeCodeClient, type CodeIntelligence } from '../../app/code-intel-client.ts';
import { KernelModeBar } from '../../app/KernelModeBar.tsx';
import { getKernelModeState, subscribeKernelMode } from '../../app/kernel-mode.ts';
import { inlineCompiledHtml } from './compiled-preview.ts';
import {
  CodeSurface, KernelDiagnosticsView, offsetAtLineCol, outlineBreadcrumbsAt, SymbolOutlineView,
  TokenStreamView, WorkbenchFrame, type BreadcrumbItem, type CodeRevealRequest, type WorkbenchTab,
} from '../workbench/index.ts';
import { tokenAtOffset } from '../workbench/token-helpers.ts';

export interface CodeWorkspaceProps {
  project: ProjectDocument;
  onChangeSourceFiles: (files: SourceFile[]) => void;
  onLog: (text: string, level?: 'info' | 'error') => void;
  onClose?: () => void;
}

/** 原始源码 ↔ Vite 编译产物 VS Code 风格工作台：Rust 词法、C++ Token 重排、Node 语法树与内嵌 Vite 编译。 */
export function CodeWorkspace(props: CodeWorkspaceProps) {
  const { project } = props;
  const [framework, setFramework] = useState<UiFramework>(project.framework);
  const [view, setView] = useState<'split' | 'raw' | 'compiled'>('split');
  const [compiledView, setCompiledView] = useState<'source' | 'preview'>('source');
  const [rawPath, setRawPath] = useState<string | null>(null);
  const [compiledPath, setCompiledPath] = useState<string | null>(null);
  const [compiled, setCompiled] = useState<DesktopCompileResultLike | null>(null);
  const [busy, setBusy] = useState(false);
  const [editSource, setEditSource] = useState(true);
  const [previewFocus, setPreviewFocus] = useState(false);
  const [intel, setIntel] = useState<CodeIntelligence | null>(null);
  const [cursorOffset, setCursorOffset] = useState(0);
  const [selRange, setSelRange] = useState<{ start: number; end: number } | null>(null);
  const [reveal, setReveal] = useState<CodeRevealRequest | null>(null);
  const tickRef = useRef(1);

  const rawFiles = project.sourceFiles || [];

  useEffect(() => {
    if (rawFiles.length > 0) return;
    const generated = generateOfflineProject(
      buildAiPromptBundle(project.name || 'Web3D 项目', DEFAULT_SYSTEM_PROMPT, ''),
      framework,
    );
    props.onChangeSourceFiles(generated.files);
  }, []);

  const activeRawPath = rawPath && rawFiles.some((file) => file.path === rawPath) ? rawPath : rawFiles[0]?.path || null;
  const activeRaw = rawFiles.find((file) => file.path === activeRawPath) || null;
  const compiledFiles = compiled?.files || [];
  const activeCompiledPath = compiledPath && compiledFiles.some((file) => file.path === compiledPath) ? compiledPath : compiledFiles[0]?.path || null;
  const activeCompiled = compiledFiles.find((file) => file.path === activeCompiledPath) || null;
  const previewHtml = useMemo(() => inlineCompiledHtml(compiledFiles), [compiledFiles]);
  const rawContent = activeRaw?.content || '';

  const execMode = useSyncExternalStore(subscribeKernelMode, () => getKernelModeState().mode, () => getKernelModeState().mode);

  const [intelCtx, setIntelCtx] = useState<{ mode: string; source: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void tokenizeCodeClient(rawContent, activeRawPath || 'auto').then((res) => {
        if (!cancelled) {
          setIntel(res);
          setIntelCtx({ mode: execMode, source: rawContent });
        }
      });
    }, 90);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [rawContent, activeRawPath, execMode]);

  const intelReady = Boolean(intel && intelCtx && intelCtx.mode === execMode && intelCtx.source === rawContent);

  const parsed = useMemo(() => {
    const htmlFile = rawFiles.find((file) => file.path === 'index.html')?.content || '';
    const jsSource = rawFiles.filter((file) => /\.(js|jsx|ts|tsx)$/.test(file.path)).map((file) => file.content).join('\n');
    const cssSource = rawFiles.filter((file) => file.path.endsWith('.css')).map((file) => file.content).join('\n');
    return parseWebSourceBundle(htmlFile, jsSource, cssSource);
  }, [rawFiles]);

  const updateRawContent = (content: string) => {
    if (!activeRawPath) return;
    props.onChangeSourceFiles(rawFiles.map((file) => (file.path === activeRawPath ? { ...file, content } : file)));
    setCompiled(null);
  };

  const addFile = () => {
    const name = window.prompt('新文件路径（例如 src/Widget.jsx）');
    if (!name) return;
    const path = name.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!path || path.includes('..') || rawFiles.some((file) => file.path === path)) return;
    props.onChangeSourceFiles([...rawFiles, { path, content: '' }]);
    setRawPath(path);
    setView('raw');
  };

  const compile = async () => {
    const bridge = currentDesktopBridge();
    if (!bridge?.compileProject) {
      props.onLog('内嵌 Node.js + Vite 运行时仅在桌面版可用', 'error');
      return;
    }
    setBusy(true);
    try {
      const result = await bridge.compileProject(rawFiles, framework);
      setCompiled(result);
      if (result?.ok) props.onLog(`内嵌 Vite 编译成功（${framework}）：${result.files.length} 个产物，${result.durationMs} ms`);
      else props.onLog(`内嵌 Vite 编译失败：${result?.logs.join('\n') || '未知错误'}`, 'error');
    } catch (error) {
      props.onLog(`内嵌 Vite 编译异常：${String(error)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const downloadRaw = () => {
    const bytes = buildZip(rawFiles.map((file) => ({ path: file.path, content: file.content })));
    downloadBytes(`${project.name || 'web3d'}-source.zip`, bytes, 'application/zip');
    props.onLog(`已下载原始源码 ZIP（${rawFiles.length} 个文件）`);
  };

  const downloadCompiled = () => {
    if (!compiled?.ok) return;
    const bytes = buildZip(compiledFiles.map((file) => ({ path: file.path, content: file.content })));
    downloadBytes(`${project.name || 'web3d'}-dist.zip`, bytes, 'application/zip');
    props.onLog(`已下载 Vite 编译产物 ZIP（${compiledFiles.length} 个文件）`);
  };

  const jumpToOffset = (start: number, end: number) => {
    tickRef.current += 1;
    setSelRange({ start, end: Math.max(start + 1, end) });
    setReveal({ start, end, tick: tickRef.current });
    setCursorOffset(start);
  };

  const tabs: WorkbenchTab[] = useMemo(() => {
    const list: WorkbenchTab[] = [];
    if (!previewFocus) {
      if (view !== 'compiled') {
        for (const f of rawFiles) list.push({ id: `raw:${f.path}`, label: f.path, kind: 'file', dataValue: f.path, badge: f.path === activeRawPath ? undefined : undefined });
      }
      if (view !== 'raw') {
        for (const f of compiledFiles.slice(0, 24)) list.push({ id: `dist:${f.path}`, label: `dist/${f.path}`, kind: 'view' });
      }
    }
    list.push({ id: 'preview', label: '成品预览', kind: 'view', badge: compiled?.ok ? '✓' : undefined });
    return list;
  }, [rawFiles, compiledFiles, view, previewFocus, activeRawPath, compiled]);

  const activeTabId = previewFocus
    ? 'preview'
    : view === 'compiled' && activeCompiledPath
      ? `dist:${activeCompiledPath}`
      : activeRawPath ? `raw:${activeRawPath}` : tabs[0]?.id || '';

  const breadcrumbs: BreadcrumbItem[] = useMemo(
    () => (intel ? outlineBreadcrumbsAt(intel.outline, cursorOffset) : []),
    [intel, cursorOffset],
  );

  const renderRawSurface = () => (
    <CodeSurface
      source={rawContent}
      intel={intel}
      diagnostics={intel?.diagnostics || []}
      editable={editSource}
      onChangeSource={updateRawContent}
      inputDataAttr="data-code-editor"
      selection={selRange}
      reveal={reveal}
      cursorOffset={cursorOffset}
      onCursorOffsetChange={setCursorOffset}
      surfaceDataAttr="raw-code"
    />
  );

  const renderCompiledPane = () => (
    <section className="wb-preview-pane" data-code-compiled-pane>
      <div className="wb-preview-head">
        <span>② Vite 编译后（只读产物） · {activeCompiledPath || 'dist'}</span>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button type="button" className="wb-inline-btn" disabled={!compiled?.ok} onClick={() => setCompiledView(compiledView === 'source' ? 'preview' : 'source')}>
            {compiledView === 'source' ? '预览成品' : '查看产物源码'}
          </button>
        </div>
      </div>
      <div className="code-status" data-code-compile-status data-node-standalone={compiled?.nodeRuntime ? (compiled.nodeRuntime.standalone ? 'true' : 'false') : undefined}>
        {compiled ? (compiled.ok ? `✓ 编译成功 · ${compiled.files.length} 文件 · ${compiled.durationMs} ms${compiled.nodeRuntime ? ` · 内置 Node ${compiled.nodeRuntime.version}${compiled.nodeRuntime.standalone ? '（独立运行时）' : ''}` : ''}` : `✗ ${compiled.logs.join('\n')}`) : '尚未编译；点击「内嵌 Vite 编译」生成产物'}
      </div>
      {compiledView === 'preview' && previewHtml ? (
        <iframe className="wb-preview-frame" data-code-preview title="Vite 编译产物预览" srcDoc={previewHtml} />
      ) : (
        <>
          {compiledFiles.length > 0 && (
            <div className="wb-compiled-file-strip">
              {compiledFiles.map((file) => (
                <button key={file.path} type="button" className={activeCompiledPath === file.path ? 'active' : ''} onClick={() => setCompiledPath(file.path)}>{file.path}</button>
              ))}
            </div>
          )}
          <pre className="code-output wb-code-readonly-pre" data-code-output>{activeCompiled?.content || '（编译后在此查看 dist 文件内容）'}</pre>
        </>
      )}
    </section>
  );

  const sidebars: Record<string, React.ReactNode> = {
    outline: (
      <SymbolOutlineView
        symbols={intel?.outline || []}
        activeOffset={cursorOffset}
        onSelect={(item) => { if (view === 'compiled' || previewFocus) setView('raw'); setPreviewFocus(false); jumpToOffset(item.selectionStart, item.selectionEnd); }}
      />
    ),
    files: (
      <div className="wb-side-scroll" data-code-explorer>
        <div className="wb-explorer-section">
          <div className="wb-explorer-title">原始源码（{rawFiles.length}）</div>
          {rawFiles.map((file) => (
            <button key={file.path} type="button" className={`wb-explorer-row${activeRawPath === file.path ? ' active' : ''}`} onClick={() => { setRawPath(file.path); setView('raw'); setPreviewFocus(false); }}>
              <span className="tk-tag">≡</span> {file.path}
            </button>
          ))}
        </div>
        <div className="wb-explorer-section">
          <div className="wb-explorer-title">编译产物（{compiledFiles.length}）</div>
          {compiledFiles.map((file) => (
            <button key={file.path} type="button" className={`wb-explorer-row${activeCompiledPath === file.path ? ' active' : ''}`} onClick={() => { setCompiledPath(file.path); setView('compiled'); setCompiledView('source'); setPreviewFocus(false); }}>
              <span className="tk-class">◇</span> {file.path}
            </button>
          ))}
        </div>
      </div>
    ),
    layers: (
      <KernelDiagnosticsView
        intel={intel}
        extraInfo={[
          { label: '鲁棒解析 HTML 标签', value: String(parsed.html.tags.length) },
          { label: '鲁棒解析 CSS 规则', value: String(parsed.css.rules.length) },
          { label: 'JS 导入 / 导出', value: `${parsed.js.imports.length} / ${parsed.js.exports.length}` },
        ]}
        onJump={(line, col) => {
          const off = offsetAtLineCol(intel?.lineStarts || new Uint32Array([0]), line - 1, col - 1, rawContent.length);
          setView('raw');
          setPreviewFocus(false);
          jumpToOffset(off, off + 1);
        }}
      />
    ),
  };

  const cursorToken = intel && cursorOffset >= 0 ? tokenAtOffset(intel.tokens, cursorOffset) : null;

  return (
    <div className="code-workspace wb-host-fill" data-code-workspace>
      <WorkbenchFrame
        title="代码开发与编译工作台"
        subtitle={`${framework.toUpperCase()} · ${view === 'split' ? '双栏对照' : view === 'raw' ? '纯原始代码' : 'Vite 编译产物'}`}
        frameDataAttr="data-code-workbench-frame"
        onClose={props.onClose}
        toolbar={(
          <div className="wb-toolbar-stack">
            <KernelModeBar compact />
            <div className="code-toolbar">
              <label>框架
                <select data-code-framework value={framework} onChange={(e) => setFramework(e.target.value as UiFramework)}>
                  <option value="react">React 19</option>
                  <option value="vue">Vue 3</option>
                </select>
              </label>
              <div className="code-seg">
                {(['split', 'raw', 'compiled'] as const).map((mode) => (
                  <button key={mode} type="button" className={view === mode && !previewFocus ? 'active' : ''} data-code-view={mode} onClick={() => { setView(mode); setPreviewFocus(false); if (mode === 'compiled') setCompiledView('source'); }}>
                    {mode === 'split' ? '双栏' : mode === 'raw' ? '纯原始代码' : 'Vite 编译后'}
                  </button>
                ))}
              </div>
              <button type="button" className="primary" data-code-compile disabled={busy || rawFiles.length === 0} onClick={() => void compile()}>
                {busy ? '编译中…' : '内嵌 Vite 编译'}
              </button>
              <button type="button" data-code-download-raw disabled={rawFiles.length === 0} onClick={downloadRaw}>下载原始源码</button>
              <button type="button" data-code-download-compiled disabled={!compiled?.ok} onClick={downloadCompiled}>下载编译产物</button>
              <span className="wb-toolbar-sep" />
              <button type="button" className={editSource ? 'active' : ''} data-code-toggle-edit onClick={() => setEditSource((v) => !v)}>
                {editSource ? '✦ 只读高亮+Minimap' : '✎ 编辑源码'}
              </button>
              <button type="button" className="ai-mini" onClick={addFile}>+ 文件</button>
            </div>
            <div className="code-parse-summary" data-code-parse-summary>
              鲁棒解析：HTML {parsed.html.tags.length} 标签 / {parsed.html.scripts.length} 脚本 / {parsed.html.steps.length} SPA 步骤 ·
              CSS {parsed.css.rules.length} 规则 · JS {parsed.js.imports.length} 导入 / {parsed.js.exports.length} 导出
              {parsed.html.diagnostics.length + parsed.css.diagnostics.length + parsed.js.diagnostics.length > 0
                ? ` · 容错提示 ${parsed.html.diagnostics.length + parsed.css.diagnostics.length + parsed.js.diagnostics.length}` : ''}
            </div>
          </div>
        )}
        activityItems={[
          { id: 'outline', label: '大纲', icon: '≡', badge: intel?.outline.length || undefined },
          { id: 'files', label: '文件', icon: '▤', badge: rawFiles.length || undefined },
          { id: 'layers', label: '内核', icon: '⚙' },
        ]}
        defaultActivity="outline"
        sidebars={sidebars}
        sidebarTitles={{ outline: '代码符号大纲', files: '资源管理器', layers: '三层内核校验' }}
        tabs={tabs}
        activeTab={activeTabId}
        onTabChange={(id) => {
          if (id === 'preview') { setPreviewFocus(true); setCompiledView('preview'); return; }
          setPreviewFocus(false);
          if (id.startsWith('raw:')) { setRawPath(id.slice(4)); setView((v) => (v === 'compiled' ? 'raw' : v)); }
          else if (id.startsWith('dist:')) { setCompiledPath(id.slice(5)); setView('compiled'); setCompiledView('source'); }
        }}
        tabDataAttrName="data-code-raw-file"
        breadcrumbs={previewFocus ? [] : breadcrumbs}
        onBreadcrumbClick={(b) => { if (view === 'compiled') setView('raw'); jumpToOffset(b.start, b.end); }}
        bottomTabs={[
          { id: 'tokens', label: 'Token 流与词法分布', badge: intel?.tokenCount },
          { id: 'kernel', label: '三层交叉校验', badge: intel && intel.diagnostics.length > 0 ? intel.diagnostics.length : undefined },
          { id: 'build', label: '编译输出' },
        ]}
        defaultBottomOpen={false}
        bottomPanels={{
          tokens: intel ? (
            <TokenStreamView
              intel={intel}
              source={rawContent}
              cursorOffset={cursorOffset}
              onInspectRange={(s, e) => { setView('raw'); setPreviewFocus(false); jumpToOffset(s, e); }}
            />
          ) : <div className="wb-empty-hint">正在解析 Token…</div>,
          kernel: (
            <KernelDiagnosticsView
              intel={intel}
              onJump={(line, col) => {
                const off = offsetAtLineCol(intel?.lineStarts || new Uint32Array([0]), line - 1, col - 1, rawContent.length);
                setView('raw');
                setPreviewFocus(false);
                jumpToOffset(off, off + 1);
              }}
            />
          ),
          build: (
            <pre className="wb-code-readonly-pre">
              {compiled ? (compiled.logs.length ? compiled.logs.join('\n') : `编译状态：${compiled.ok ? '成功' : '失败'} · ${compiled.files.length} 个产物文件`) : '尚未运行内嵌 Vite 编译（桌面版可用）'}
            </pre>
          ),
        }}
        secondarySidebar={intel ? (
          <KernelDiagnosticsView
            intel={intel}
            extraInfo={[
              { label: '当前选中 Token', value: cursorToken ? TOKEN_KIND_NAMES[cursorToken.kind] : '—' },
              { label: '标签配对数', value: String(intel.tagPairs.length / 4) },
            ]}
          />
        ) : undefined}
        secondaryTitle="内核分析"
        defaultSecondaryOpen={false}
        statusLeft={(
          <>
            <span className="wb-status-item" data-code-exec-mode data-exec-mode={intelReady ? execMode : 'pending'} data-exec-ready={intelReady ? 'true' : 'false'} data-token-count={intelReady && intel ? intel.tokenCount : ''} title={intelReady ? intel?.kernel.nativeLayers.join(' + ') : '正在按当前模式重算'}>{execMode === 'desktop-native' ? '桌面模式 · 非 WASM' : execMode === 'server-client-wasm' ? '服务器 · 用户处理 WASM' : '服务器 · 服务器处理非 WASM'} · {intelReady && intel ? (intel.kernel.nativeLayers.filter((s) => s.startsWith('rust') || s.startsWith('cpp') || s.startsWith('server') || s.startsWith('ts-fallback')).join(' · ') + ` · ${intel.tokenCount} tokens`) : '正在重算…'}</span>
            {compiled && <span className="wb-status-item" data-code-node-runtime={compiled.nodeRuntime ? `${compiled.nodeRuntime.version}|${compiled.nodeRuntime.standalone}` : ''}>{compiled.ok ? `Vite ✓ ${compiled.durationMs}ms${compiled.nodeRuntime?.version ? ` · Node ${compiled.nodeRuntime.version}` : ''}` : 'Vite 编译失败'}</span>}
          </>
        )}
        statusRight={(
          <>
            <span className="wb-status-item">Ln {cursorOffset >= 0 && intel ? (intel.lineStarts.filter((s) => s <= cursorOffset).length || 1) : 1}</span>
            {cursorToken && <span className="wb-status-item">{TOKEN_KIND_NAMES[cursorToken.kind]}</span>}
            <span className="wb-status-item">{intel ? `${intel.tokenCount} tokens · ${intel.lineCount} 行` : '…'}</span>
            <span className="wb-status-item">UTF-8 · {(intel?.language || 'javascript').toUpperCase()}</span>
          </>
        )}
      >
        {previewFocus ? (
          <div className="wb-preview-pane" data-code-compiled-pane>
            <div className="wb-preview-head"><span>成品预览（内联 Vite 编译产物）</span><span>{compiled?.ok ? `${compiled.files.length} 个产物文件` : '尚未编译'}</span></div>
            {previewHtml ? (
              <iframe className="wb-preview-frame" data-code-preview title="Vite 编译产物预览" srcDoc={previewHtml} />
            ) : (
              <div className="wb-empty-hint">点击顶部「内嵌 Vite 编译」生成可预览成品（需桌面版运行时）</div>
            )}
          </div>
        ) : view === 'split' ? (
          <div className="wb-split-2 code-panes mode-split">
            <section className="wb-preview-pane" data-code-raw-pane>
              <div className="wb-preview-head">
                <strong>① 纯原始代码（用户编辑，随项目保存） · {activeRawPath}</strong>
                <button type="button" className="wb-inline-btn" onClick={addFile}>+ 文件</button>
              </div>
              <div className="wb-preview-fill">{renderRawSurface()}</div>
            </section>
            {renderCompiledPane()}
          </div>
        ) : view === 'raw' ? (
          <div className="code-panes mode-raw" style={{ display: 'flex', flex: 1, minHeight: 0 }}>
            <section className="wb-preview-pane" data-code-raw-pane style={{ flex: 1, minHeight: 0, border: 'none' }}>
              <div className="wb-preview-head"><strong>① 纯原始代码 · {activeRawPath}</strong><button type="button" className="wb-inline-btn" onClick={addFile}>+ 文件</button></div>
              <div className="wb-preview-fill">{renderRawSurface()}</div>
            </section>
          </div>
        ) : (
          renderCompiledPane()
        )}
      </WorkbenchFrame>
    </div>
  );
}
