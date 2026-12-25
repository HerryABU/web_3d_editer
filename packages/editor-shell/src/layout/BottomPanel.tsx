import { useState } from 'react';
import type { SceneCompileResult } from '@web3d/scene-codegen';
import type { GeneratedProject } from '@web3d/project-codegen';
import type { ConsoleEntry, WorkspaceState } from '../app/workspace-state.ts';
import { t } from '../app/localization.ts';
import { ProjectFilesPanel } from './project/ProjectFilesPanel.tsx';

export interface BottomPanelProps {
  tab: WorkspaceState['bottomTab'];
  result: SceneCompileResult | null;
  error: string | null;
  console: ConsoleEntry[];
  dataTables: Record<string, number[]>;
  projectResult: GeneratedProject | null;
  projectError: string | null;
  projectBlocked: boolean;
  projectCompiling: boolean;
  onSetTab: (tab: WorkspaceState['bottomTab']) => void;
  onExportProject: () => void;
  onImportDataTable: (name: string, values: number[]) => void;
}

const TAB_LABELS: Record<WorkspaceState['bottomTab'], string> = {
  code: 'ui.code',
  project: 'ui.projectFiles',
  console: 'ui.console',
  data: 'ui.dataTable',
};

export function BottomPanel(props: BottomPanelProps) {
  const {
    tab, result, error, console: logs, dataTables,
    projectResult, projectError, projectBlocked, projectCompiling,
    onSetTab, onExportProject, onImportDataTable,
  } = props;
  const [dataText, setDataText] = useState('');
  const [dataError, setDataError] = useState('');
  const lines = (result?.code || '').split('\n');

  return (
    <section className="bottom-panel">
      <div className="bottom-tabs">
        {(['code', 'project', 'console', 'data'] as const).map((item) => (
          <button key={item} className={tab === item ? 'active' : ''} onClick={() => onSetTab(item)}>
            {t(TAB_LABELS[item])}
          </button>
        ))}
        <span className="code-stats">
          {tab === 'project' ? (
            projectResult
              ? <>独立项目: {projectResult.files.length} 文件 · {(projectResult.totalBytes / 1024).toFixed(1)} KB · {projectResult.framework === 'vue' ? 'Vue 3' : 'React 19'} · {projectResult.mode}</>
              : (projectCompiling ? '正在生成独立项目…' : '独立项目未生成')
          ) : (
            <>{t('ui.lines')}: {result?.lineCount || 0} · {t('ui.bundle')}: {((result?.estimatedBundleBytes || 0) / 1024 / 1024).toFixed(2)} MB · 实体: {result?.entityCount || 0}</>
          )}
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
      {tab === 'project' && (
        <ProjectFilesPanel
          result={projectResult}
          error={projectError}
          blocked={projectBlocked}
          compiling={projectCompiling}
          onExport={onExportProject}
        />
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
