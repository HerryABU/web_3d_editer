import { useState } from 'react';
import type { SceneCompileResult } from '@web3d/scene-codegen';
import type { ConsoleEntry, WorkspaceState } from '../app/workspace-state.ts';
import { t } from '../app/localization.ts';

export interface BottomPanelProps {
  tab: WorkspaceState['bottomTab'];
  result: SceneCompileResult | null;
  error: string | null;
  console: ConsoleEntry[];
  dataTables: Record<string, number[]>;
  onSetTab: (tab: WorkspaceState['bottomTab']) => void;
  onImportDataTable: (name: string, values: number[]) => void;
}

export function BottomPanel({ tab, result, error, console: logs, dataTables, onSetTab, onImportDataTable }: BottomPanelProps) {
  const [dataText, setDataText] = useState('');
  const [dataError, setDataError] = useState('');
  const lines = (result?.code || '').split('\n');

  return (
    <section className="bottom-panel">
      <div className="bottom-tabs">
        {(['code', 'console', 'data'] as const).map((item) => (
          <button key={item} className={tab === item ? 'active' : ''} onClick={() => onSetTab(item)}>
            {t(`ui.${item === 'code' ? 'code' : item === 'console' ? 'console' : 'dataTable'}`)}
          </button>
        ))}
        <span className="code-stats">
          {t('ui.lines')}: {result?.lineCount || 0} · {t('ui.bundle')}: {((result?.estimatedBundleBytes || 0) / 1024 / 1024).toFixed(2)} MB · 实体: {result?.entityCount || 0}
        </span>
      </div>
      {tab === 'code' && (
        <div className="code-body">
          <div className="import-list">
            {error ? <span className="error-text">{error}</span> : (result?.imports || []).join('  |  ')}
          </div>
          <div className="code-lines">
            {lines.map((line, index) => (
              <div className="code-line" key={index}>
                <span className="line-no">{index + 1}</span>
                <code>{line || ' '}</code>
              </div>
            ))}
          </div>
        </div>
      )}
      {tab === 'console' && (
        <div className="console-body">
          {[...logs, ...(error ? [{ level: 'error' as const, text: error }] : [])].map((entry, index) => (
            <div key={index} className={`console-row ${entry.level}`}>
              <span className="console-level">{entry.level.toUpperCase()}</span>
              <span>{entry.text}</span>
            </div>
          ))}
        </div>
      )}
      {tab === 'data' && (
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
              } catch (err) { setDataError(String(err)); }
            }}>导入数值数组</button>
          </div>
          <textarea value={dataText} onChange={(e) => setDataText(e.target.value)} placeholder="[0.1, 0.5, 1.2]" />
          {dataError && <div className="console-row error">{dataError}</div>}
          <pre>{JSON.stringify(dataTables, null, 2)}</pre>
        </div>
      )}
    </section>
  );
}
