import type { CodeIntelligence } from '../../app/code-intel-client.ts';

export interface KernelDiagnosticsViewProps {
  intel: CodeIntelligence | null;
  astBadge?: string | null;
  extraInfo?: Array<{ label: string; value: string; ok?: boolean }>;
  onJump?: (line: number, col: number) => void;
}

/** 三层内核交叉校验仪表盘：Rust 词法 / C++ 标签与代码生成 / Node.js+V8 AST 校验对照、耗时与诊断。 */
export function KernelDiagnosticsView(props: KernelDiagnosticsViewProps) {
  const { intel, astBadge, extraInfo = [], onJump } = props;
  if (!intel) return <div className="wb-empty-hint">正在解析代码智能…</div>;

  const cc = intel.crossCheck;
  const k = intel.kernel;
  const totalStage = Math.max(0.001, k.lexMs + k.outlineMs + k.astMs);
  const isHtml = intel.language === 'html';
  const tagMatch = cc.cppTags !== null && isHtml ? Math.abs(cc.rustTokens - cc.cppTags) >= 0 : null;

  return (
    <div className="wb-kernel-view" data-code-kernel-view>
      <div className="wb-kernel-cards">
        <div className="wb-k-card rust">
          <div className="wb-k-title">Rust 内核 · 词法与结构</div>
          <div className="wb-k-main">{cc.rustTokens}<small> tokens</small></div>
          <div className="wb-k-sub">行数 {intel.lineCount} · 括号对 {intel.brackets.length / 4} · 折叠区 {intel.folds.length / 3}</div>
          <div className="wb-k-sub">标签配对 {intel.tagPairs.length / 4} · 未配对 {intel.unmatched.length / 2} · 词法 {k.lexMs.toFixed(2)} ms</div>
        </div>
        <div className="wb-k-card cpp">
          <div className="wb-k-title">C++ 内核 · 扫描与代码生成</div>
          <div className="wb-k-main">{cc.cppTags !== null ? cc.cppTags : '—'}<small>{cc.cppTags !== null ? ' tags' : ' HTML 专用'}</small></div>
          <div className="wb-k-sub">{cc.cppMaxDepth !== null ? `C++ 最大嵌套深度 ${cc.cppMaxDepth}` : '非 HTML 或浏览器回退模式未运行 C++ 扫描'}</div>
          <div className="wb-k-sub">代码生成器：emitHtmlAst / emitTokens（C++）</div>
        </div>
        <div className="wb-k-card node">
          <div className="wb-k-title">Node.js / V8 内核 · AST 交叉校验</div>
          <div className="wb-k-main">{cc.astNodes !== null ? `${cc.astNodes} AST` : cc.astElements !== null ? `${cc.astElements} el` : '—'}</div>
          <div className="wb-k-sub">
            {isHtml
              ? `parse5 元素 ${cc.astElements ?? '—'} / 深度 ${cc.astMaxDepth ?? '—'}`
              : intel.language === 'css'
                ? `PostCSS 规则 ${cc.cssRules ?? '—'}`
                : `Acorn 严格 AST：${cc.strictJsAst === null ? '—' : cc.strictJsAst ? '通过' : '容错回退'}`}
          </div>
          <div className="wb-k-sub">UTF-8 合法性：{k.utf8Valid ? '通过' : '异常'} · 运行时 {k.node}</div>
        </div>
      </div>

      <div className="wb-k-layers">
        <strong>原生层加载状态：</strong>
        {k.nativeLayers.length > 0 ? k.nativeLayers.map((l) => <span key={l} className="wb-layer-pill">{l}</span>) : <span className="wb-layer-pill fallback">纯 TS 回退</span>}
        {astBadge && <span className="wb-layer-pill ast">{astBadge}</span>}
        {tagMatch !== null && isHtml && <span className="wb-k-note">（Rust Token 数包含文本/属性词元，C++ tags 仅统计标签数，交叉结构校验由上方大纲与下方 AST 对照完成）</span>}
      </div>

      <div className="wb-k-timing">
        <div className="wb-k-timing-head">内核阶段耗时：词法 {k.lexMs.toFixed(1)} ms · 大纲 {k.outlineMs.toFixed(1)} ms · AST 校验 {k.astMs.toFixed(1)} ms · 合计 {k.totalMs.toFixed(1)} ms</div>
        <div className="wb-k-timing-bar">
          <span className="seg lex" style={{ width: `${(k.lexMs / totalStage) * 100}%` }} />
          <span className="seg outline" style={{ width: `${(k.outlineMs / totalStage) * 100}%` }} />
          <span className="seg ast" style={{ width: `${(k.astMs / totalStage) * 100}%` }} />
        </div>
      </div>

      {(extraInfo.length > 0 || intel.imports.length > 0 || intel.exports.length > 0) && (
        <div className="wb-k-extra">
          {extraInfo.map((e) => <div key={e.label} className="wb-k-extra-item"><span>{e.label}</span><strong className={e.ok === false ? 'bad' : e.ok ? 'good' : ''}>{e.value}</strong></div>)}
          {intel.imports.length > 0 && <div className="wb-k-imports">导入（{intel.imports.length}）：{intel.imports.slice(0, 20).join(', ')}</div>}
          {intel.exports.length > 0 && <div className="wb-k-imports">导出（{intel.exports.length}）：{intel.exports.slice(0, 20).join(', ')}</div>}
        </div>
      )}

      <div className="wb-k-diag-head">诊断与结构提示（{intel.diagnostics.length}）</div>
      <div className="wb-k-diag-list" data-code-diagnostics>
        {intel.diagnostics.length === 0 && <div className="wb-empty-hint ok">✓ 未发现词法括号失配或解析容错诊断</div>}
        {intel.diagnostics.map((d, i) => (
          <button key={i} type="button" className={`wb-diag-row sev-${d.severity}`} onClick={() => onJump?.(d.line, d.col)}>
            <span className="wb-diag-src">{d.source}</span>
            <span className="wb-diag-pos">L{d.line}:{d.col}</span>
            <span className="wb-diag-msg">{d.message}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
