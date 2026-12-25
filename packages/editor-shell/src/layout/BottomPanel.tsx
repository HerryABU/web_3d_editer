import { useState } from 'react';
import type { ConsoleEntry, EditorState } from '../app/editor-state.ts';
import { t } from '../app/localization.ts';

export interface BottomPanelProps {
  state: EditorState;
  code: string;
  imports: string[];
  lineCount: number;
  estimatedBundleBytes: number;
  sourceMap: { generatedLine: number; nodeId: string }[];
  generationError: string | null;
  onSelectNode: (id: string) => void;
  onSetTab: (tab: EditorState['bottomTab']) => void;
  onImportDataTable: (name: string, values: number[]) => void;
}

export function BottomPanel({
  state, code, imports, lineCount, estimatedBundleBytes, sourceMap, generationError, onSelectNode, onSetTab, onImportDataTable,
}: BottomPanelProps) {
  const [dataText, setDataText] = useState('');
  const [dataError, setDataError] = useState('');
  const lines = code.split('\n');
  const lineToNode = new Map<number, string>();
  for (const entry of sourceMap) lineToNode.set(entry.generatedLine, entry.nodeId);
  const selectedNodeLines = new Set(
    sourceMap.filter((e) => e.nodeId === state.selectedNodeId).map((e) => e.generatedLine),
  );
  const consoleEntries: ConsoleEntry[] = [
    ...state.console,
    ...(generationError ? [{ level: 'error' as const, text: generationError }] : []),
  ];

  return (
    <section className="bottom-panel">
      <div className="bottom-tabs">
        {(['code', 'console', 'data'] as const).map((tab) => (
          <button key={tab} className={state.bottomTab === tab ? 'active' : ''} onClick={() => onSetTab(tab)}>
            {t(`ui.${tab === 'code' ? 'code' : tab === 'console' ? 'console' : 'dataTable'}`)}
          </button>
        ))}
        <span className="code-stats">
          {t('ui.imports')}: {imports.length} · {t('ui.lines')}: {lineCount} · {t('ui.bundle')}: {(estimatedBundleBytes / 1024 / 1024).toFixed(2)} MB
        </span>
      </div>
      {state.bottomTab === 'code' && (
        <div className="code-body">
          <div className="import-list">{imports.join('  |  ') || '无外部导入'}</div>
          <div className="code-lines">
            {lines.map((line, index) => {
              const lineNo = index + 1;
              const nodeId = lineToNode.get(lineNo);
              return (
                <div
                  key={lineNo}
                  className={`code-line ${nodeId ? 'mapped' : ''} ${selectedNodeLines.has(lineNo) ? 'highlight' : ''}`}
                  onClick={() => nodeId && onSelectNode(nodeId)}
                >
                  <span className="line-no">{lineNo}</span>
                  <code>{line || ' '}</code>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {state.bottomTab === 'console' && (
        <div className="console-body">
          {consoleEntries.map((entry, index) => (
            <div key={index} className={`console-row ${entry.level}`}>
              <span className="console-level">{entry.level.toUpperCase()}</span>
              <span>{entry.text}</span>
            </div>
          ))}
        </div>
      )}
      {state.bottomTab === 'data' && (
        <div className="data-body">
          <div className="data-hint">电路求解结果等数值序列可通过数据表导入，作为 3D 运动节点的常量输入（不通过节点连线）。</div>
          <div className="data-import">
            <input placeholder="数据表名称，如 circuit-voltage" id="data-table-name" />
            <button onClick={() => {
              const name = (document.getElementById('data-table-name') as HTMLInputElement).value.trim() || 'circuit-voltage';
              try {
                const parsed = JSON.parse(dataText);
                if (!Array.isArray(parsed) || !parsed.every((v) => typeof v === 'number')) throw new Error('需要数值数组');
                onImportDataTable(name, parsed);
                setDataError('');
              } catch (error) {
                setDataError(String(error));
              }
            }}>导入数值数组</button>
          </div>
          <textarea value={dataText} onChange={(e) => setDataText(e.target.value)} placeholder="[0.1, 0.5, 1.2]" />
          {dataError && <div className="console-row error">{dataError}</div>}
          <pre>{JSON.stringify(state.graph.dataTables || {}, null, 2)}</pre>
        </div>
      )}
    </section>
  );
}
