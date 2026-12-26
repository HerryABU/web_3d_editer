import { useState } from 'react';
import {
  buildAiPromptBundle, DEFAULT_SYSTEM_PROMPT, generateWithAi,
  type AiGenerationResult, type AiProviderOptions,
} from '@web3d/ai-generation';
import type { UiFramework } from '@web3d/project-model';
import { currentDesktopBridge } from '../../app/desktop-bridge.ts';

export interface AiGenerationPanelProps {
  defaultSystemDocs: string;
  framework: UiFramework;
  onLog: (text: string, level?: 'info' | 'error') => void;
  onInsertSummary?: (text: string) => void;
}

const STORAGE_KEY = 'web3d.ai.provider';

function savedProvider(): AiProviderOptions {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) as AiProviderOptions : {};
  } catch {
    return {};
  }
}

/** AI 生成抽屉：用户提示词 / 系统提示词 / 系统功能文档三部分独立编辑并整体转发，生成后可交给内嵌 Vite 编译。 */
export function AiGenerationPanel(props: AiGenerationPanelProps) {
  const [userPrompt, setUserPrompt] = useState('做一个太阳系行星环绕的 3D 演示页面');
  const [systemPrompt, setSystemPrompt] = useState(DEFAULT_SYSTEM_PROMPT);
  const [systemDocs, setSystemDocs] = useState(props.defaultSystemDocs);
  const [provider, setProvider] = useState<AiProviderOptions>(savedProvider);
  const [framework, setFramework] = useState<UiFramework>(props.framework);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AiGenerationResult | null>(null);
  const [compileInfo, setCompileInfo] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);

  const saveProvider = (patch: Partial<AiProviderOptions>) => {
    const next = { ...provider, ...patch };
    setProvider(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* 隐私模式忽略 */ }
  };

  const generate = async () => {
    setBusy(true);
    setCompileInfo(null);
    try {
      const bundle = buildAiPromptBundle(userPrompt, systemPrompt, systemDocs);
      const generated = await generateWithAi(bundle, framework, provider);
      setResult(generated);
      setSelectedFile(generated.files[0]?.path ?? null);
      props.onLog(`AI 生成（${generated.provider}）：${generated.explanation}`);
    } catch (error) {
      props.onLog(`AI 生成失败：${String(error)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const compile = async () => {
    if (!result) return;
    const bridge = currentDesktopBridge();
    if (!bridge?.compileProject) {
      setCompileInfo('内嵌 Node.js + Vite 运行时仅在桌面版可用；生成文件仍可导出后自行构建。');
      return;
    }
    setBusy(true);
    try {
      const compiled = await bridge.compileProject(result.files, framework);
      if (!compiled) throw new Error('桌面桥未返回编译结果');
      if (!compiled.ok) {
        setCompileInfo(`编译失败：${compiled.logs.join('\n')}`);
        props.onLog('内嵌 Vite 编译失败', 'error');
      } else {
        setCompileInfo(`✓ 内嵌 Node.js + Vite 编译成功：${compiled.files.length} 个产物，耗时 ${compiled.durationMs} ms`);
        props.onLog(`内嵌 Vite 编译成功（${framework}）：${compiled.files.map((file) => file.path).join(', ')}`);
      }
    } catch (error) {
      setCompileInfo(`编译异常：${String(error)}`);
      props.onLog(`内嵌 Vite 编译异常：${String(error)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const onInsertSummary = props.onInsertSummary;
  return (
    <div className="ai-panel" data-ai-panel>
      <div className="ai-panel-head">
        <strong>AI 生成（三段式提示词）</strong>
        <span>用户提示词 + 系统提示词 + 系统功能文档 → 整体转发给 AI</span>
      </div>
      <label className="ai-field">
        <span>① 用户提示词</span>
        <textarea data-ai-user-prompt rows={3} value={userPrompt} onChange={(e) => setUserPrompt(e.target.value)} placeholder="描述想生成的页面 / 交互 / 3D 内容" />
      </label>
      <label className="ai-field">
        <span>② 系统提示词</span>
        <textarea data-ai-system-prompt rows={4} value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} />
      </label>
      <label className="ai-field">
        <span>③ 系统功能文档（由编辑器真实功能目录生成，可编辑）</span>
        <textarea data-ai-system-docs rows={6} value={systemDocs} onChange={(e) => setSystemDocs(e.target.value)} />
        <button type="button" className="ai-mini" onClick={() => setSystemDocs(props.defaultSystemDocs)}>恢复真实功能目录</button>
      </label>
      <div className="ai-row">
        <label>框架
          <select data-ai-framework value={framework} onChange={(e) => setFramework(e.target.value as UiFramework)}>
            <option value="react">React 19</option>
            <option value="vue">Vue 3</option>
          </select>
        </label>
        <label>AI 端点（OpenAI 兼容，留空走离线生成器）
          <input data-ai-endpoint value={provider.endpoint || ''} placeholder="https://api.example.com/v1/chat/completions" onChange={(e) => saveProvider({ endpoint: e.target.value || undefined })} />
        </label>
        <label>模型
          <input value={provider.model || ''} placeholder="gpt-4o-mini" onChange={(e) => saveProvider({ model: e.target.value || undefined })} />
        </label>
        <label>API Key（仅存本机浏览器）
          <input type="password" value={provider.apiKey || ''} placeholder="sk-..." onChange={(e) => saveProvider({ apiKey: e.target.value || undefined })} />
        </label>
      </div>
      <div className="ai-actions">
        <button type="button" className="primary" data-ai-generate disabled={busy} onClick={() => void generate()}>{busy ? '处理中…' : '生成 React/Vue 项目'}</button>
        <button type="button" data-ai-compile disabled={busy || !result} onClick={() => void compile()}>内嵌 Node.js + Vite 编译</button>
        {result && onInsertSummary && (
          <button type="button" onClick={() => result && onInsertSummary(result.explanation)}>将说明插入当前页</button>
        )}
      </div>
      {compileInfo && <p className="ai-compile-info" data-ai-compile-info>{compileInfo}</p>}
      {result && (
        <div className="ai-result">
          <div className="ai-result-summary">{result.explanation}</div>
          <div className="ai-file-list">
            {result.files.map((file) => (
              <button key={file.path} type="button" className={selectedFile === file.path ? 'active' : ''} onClick={() => setSelectedFile(file.path)}>{file.path}</button>
            ))}
          </div>
          {selectedFile && (
            <pre className="ai-file-preview" data-ai-file-preview>{result.files.find((file) => file.path === selectedFile)?.content}</pre>
          )}
        </div>
      )}
    </div>
  );
}
