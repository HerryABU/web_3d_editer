import { useEffect, useMemo, useState } from 'react';
import { buildAiPromptBundle, DEFAULT_SYSTEM_PROMPT, generateOfflineProject } from '@web3d/ai-generation';
import { buildZip } from '@web3d/project-codegen';
import { parseWebSourceBundle } from '@web3d/web-source-parser';
import type { ProjectDocument, SourceFile, UiFramework } from '@web3d/project-model';
import { currentDesktopBridge, type DesktopCompileResultLike } from '../../app/desktop-bridge.ts';
import { downloadBytes } from '../../app/download.ts';
import { inlineCompiledHtml } from './compiled-preview.ts';

export interface CodeWorkspaceProps {
  project: ProjectDocument;
  onChangeSourceFiles: (files: SourceFile[]) => void;
  onLog: (text: string, level?: 'info' | 'error') => void;
}

/** 原始源码 ↔ Vite 编译后双视图：用户编辑原始文件，内嵌 Node.js + Vite 产出编译产物，两者可分别预览与下载。 */
export function CodeWorkspace(props: CodeWorkspaceProps) {
  const { project } = props;
  const [framework, setFramework] = useState<UiFramework>(project.framework);
  const [view, setView] = useState<'split' | 'raw' | 'compiled'>('split');
  const [compiledView, setCompiledView] = useState<'source' | 'preview'>('source');
  const [rawPath, setRawPath] = useState<string | null>(null);
  const [compiledPath, setCompiledPath] = useState<string | null>(null);
  const [compiled, setCompiled] = useState<DesktopCompileResultLike | null>(null);
  const [busy, setBusy] = useState(false);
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

  return (
    <div className="code-workspace" data-code-workspace>
      <div className="code-toolbar">
        <label>框架
          <select data-code-framework value={framework} onChange={(e) => setFramework(e.target.value as UiFramework)}>
            <option value="react">React 19</option>
            <option value="vue">Vue 3</option>
          </select>
        </label>
        <div className="code-seg">
          {(['split', 'raw', 'compiled'] as const).map((mode) => (
            <button key={mode} type="button" className={view === mode ? 'active' : ''} data-code-view={mode} onClick={() => setView(mode)}>
              {mode === 'split' ? '双栏' : mode === 'raw' ? '纯原始代码' : 'Vite 编译后'}
            </button>
          ))}
        </div>
        <button type="button" className="primary" data-code-compile disabled={busy || rawFiles.length === 0} onClick={() => void compile()}>
          {busy ? '编译中…' : '内嵌 Vite 编译'}
        </button>
        <button type="button" data-code-download-raw disabled={rawFiles.length === 0} onClick={downloadRaw}>下载原始源码</button>
        <button type="button" data-code-download-compiled disabled={!compiled?.ok} onClick={downloadCompiled}>下载编译产物</button>
      </div>
      <div className="code-parse-summary" data-code-parse-summary>
        鲁棒解析：HTML {parsed.html.tags.length} 标签 / {parsed.html.scripts.length} 脚本 / {parsed.html.steps.length} SPA 步骤 ·
        CSS {parsed.css.rules.length} 规则 · JS {parsed.js.imports.length} 导入 / {parsed.js.exports.length} 导出
        {parsed.html.diagnostics.length + parsed.css.diagnostics.length + parsed.js.diagnostics.length > 0
          ? ` · 容错提示 ${parsed.html.diagnostics.length + parsed.css.diagnostics.length + parsed.js.diagnostics.length}` : ''}
      </div>
      <div className={`code-panes mode-${view}`}>
        {view !== 'compiled' && (
          <section className="code-pane" data-code-raw-pane>
            <div className="code-pane-head">
              <strong>① 纯原始代码（用户编辑，随项目保存）</strong>
              <button type="button" className="ai-mini" onClick={addFile}>+ 文件</button>
            </div>
            <div className="code-file-list">
              {rawFiles.map((file) => (
                <button
                  key={file.path}
                  type="button"
                  className={activeRawPath === file.path ? 'active' : ''}
                  data-code-raw-file={file.path}
                  onClick={() => setRawPath(file.path)}
                >{file.path}</button>
              ))}
            </div>
            <textarea
              className="code-editor"
              data-code-editor
              spellCheck={false}
              value={activeRaw?.content || ''}
              onChange={(e) => updateRawContent(e.target.value)}
              placeholder="选择或新建一个文件开始编辑原始代码"
            />
          </section>
        )}
        {view !== 'raw' && (
          <section className="code-pane" data-code-compiled-pane>
            <div className="code-pane-head">
              <strong>② Vite 编译后（只读产物）</strong>
              <button
                type="button"
                className="ai-mini"
                disabled={!compiled?.ok}
                onClick={() => setCompiledView(compiledView === 'source' ? 'preview' : 'source')}
              >{compiledView === 'source' ? '预览成品' : '查看产物源码'}</button>
            </div>
            <div className="code-status" data-code-compile-status>
              {compiled ? (compiled.ok ? `✓ 编译成功 · ${compiled.files.length} 文件 · ${compiled.durationMs} ms` : `✗ ${compiled.logs.join('\n')}`) : '尚未编译；点击「内嵌 Vite 编译」生成产物'}
            </div>
            {compiledView === 'preview' && previewHtml ? (
              <iframe className="code-preview" data-code-preview title="Vite 编译产物预览" srcDoc={previewHtml} />
            ) : (
              <>
                <div className="code-file-list">
                  {compiledFiles.map((file) => (
                    <button key={file.path} type="button" className={activeCompiledPath === file.path ? 'active' : ''} onClick={() => setCompiledPath(file.path)}>{file.path}</button>
                  ))}
                </div>
                <pre className="code-output" data-code-output>{activeCompiled?.content || '（编译后在此查看 dist 文件内容）'}</pre>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
