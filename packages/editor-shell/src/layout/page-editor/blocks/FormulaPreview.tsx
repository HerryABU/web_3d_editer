import { useMemo } from 'react';
import katex from 'katex';
import { analyzeFormula } from '@web3d/formula-core';

export interface FormulaPreviewProps {
  source: string;
  scope: Record<string, number | undefined>;
  precision?: number;
  showValue?: boolean;
  block?: boolean;
}

/** 公式渲染：LaTeX 用 KaTeX 渲染，结果用当前变量作用域实时求值。 */
export function FormulaPreview(props: FormulaPreviewProps) {
  const { source, scope, precision = 4, showValue = true, block = false } = props;
  const analysis = useMemo(() => analyzeFormula(source, scope, precision), [source, scope, precision]);
  const html = useMemo(() => {
    if (!analysis.latex) return '';
    try {
      return katex.renderToString(analysis.latex, {
        throwOnError: false,
        displayMode: block,
        strict: false,
      });
    } catch {
      return '';
    }
  }, [analysis.latex, block]);

  return (
    <div className="formula-preview" data-formula-state={analysis.syntaxError ? 'error' : 'ok'}>
      {analysis.syntaxError ? (
        <span className="formula-error">公式语法错误：{analysis.syntaxError}</span>
      ) : (
        <span className="formula-math" dangerouslySetInnerHTML={{ __html: html }} />
      )}
      {showValue && analysis.display !== undefined && (
        <span className="formula-value">= {analysis.display}</span>
      )}
      {showValue && analysis.valueError && (
        <span className="formula-error">{analysis.valueError}</span>
      )}
    </div>
  );
}
