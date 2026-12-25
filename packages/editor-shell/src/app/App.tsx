import { useMemo, useReducer, useState } from 'react';
import { buildExportBundle, getTemplateLookup } from '@web3d/codegen-templates';
import { templatesForEngine, type EngineId, type GraphDocument } from '@web3d/graph-model';
import { checkBrowserExportLicenses } from '@web3d/export-runtime';
import { buildPreviewHtml, compileGeneratedCode, mapRuntimeError } from '@web3d/preview-runtime';
import licenses from '../../../../licenses.json';
import { GraphCanvas } from '../canvas/GraphCanvas.tsx';
import { BottomPanel } from '../layout/BottomPanel.tsx';
import { NodePalette } from '../layout/NodePalette.tsx';
import { PreviewPane } from '../layout/PreviewPane.tsx';
import { PropertiesPanel } from '../layout/PropertiesPanel.tsx';
import { TopBar } from '../layout/TopBar.tsx';
import { createInitialState, editorReducer } from './editor-state.ts';
import { useCodegen } from './use-codegen.ts';

function downloadFile(name: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function App() {
  const [state, dispatch] = useReducer(editorReducer, undefined, () => createInitialState('threejs'));
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewLineOffset, setPreviewLineOffset] = useState(0);
  const { result, error: generationError } = useCodegen(state.graph);

  const lookup = useMemo(() => getTemplateLookup(state.graph.engine), [state.graph.engine]);
  const templates = useMemo(() => templatesForEngine(lookup, state.graph.engine), [lookup, state.graph.engine]);
  const selectedNode = state.graph.nodes.find((n) => n.id === state.selectedNodeId) || null;
  const versions = useMemo(() => Object.fromEntries(
    licenses.dependencies
      .filter((d) => ['three', '@babylonjs/core', 'playcanvas', '@dimforge/rapier3d-compat', '@babylonjs/havok'].includes(d.name))
      .map((d) => [d.name, d.version]),
  ), []);

  const handlePreview = async () => {
    if (!result) return;
    try {
      const compiled = await compileGeneratedCode(result.code);
      const doc = buildPreviewHtml(state.graph.engine, compiled.js);
      setPreviewLineOffset(doc.lineOffset);
      setPreviewHtml(doc.html);
      dispatch({ type: 'set-preview', error: { level: 'info', text: `预览已编译并运行（${compiled.lineCount} 行 TS）` } });
    } catch (err) {
      dispatch({ type: 'set-preview', error: { level: 'error', text: `预览编译失败: ${String(err)}` } });
    }
  };

  const handleExport = async () => {
    try {
      const bundle = await buildExportBundle(state.graph, licenses);
      const licenseResult = checkBrowserExportLicenses(bundle.dependencies, licenses);
      if (!licenseResult.ok) {
        dispatch({ type: 'set-issue', issue: null });
        dispatch({ type: 'set-tab', tab: 'console' });
        dispatch({ type: 'set-preview', error: { level: 'error', text: `EXPORT BLOCKED: ${licenseResult.violations.join('; ')}` } });
        return;
      }
      downloadFile('main.ts', bundle.mainTs);
      downloadFile('package.json', bundle.packageJson);
      downloadFile('licenses.json', bundle.licensesJson);
      dispatch({ type: 'set-preview', error: { level: 'info', text: '已导出 main.ts、package.json、licenses.json' } });
    } catch (err) {
      dispatch({ type: 'set-preview', error: { level: 'error', text: `导出失败: ${String(err)}` } });
    }
  };

  const handleSave = () => downloadFile(`${state.graph.name || 'scene'}.json`, JSON.stringify(state.graph, null, 2));
  const handleLoad = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async () => {
      const text = await input.files![0].text();
      const graph = JSON.parse(text) as GraphDocument;
      dispatch({ type: 'load-graph', graph });
      setPreviewHtml(null);
    };
    input.click();
  };

  return (
    <div className="app-shell">
      <TopBar
        name={state.graph.name}
        engine={state.graph.engine}
        versions={versions}
        onRename={(name) => dispatch({ type: 'set-name', name })}
        onNewProject={(engine) => { dispatch({ type: 'new-project', engine, name: 'untitled-scene' }); setPreviewHtml(null); }}
        onSave={handleSave}
        onLoad={handleLoad}
        onPreview={handlePreview}
        onExport={handleExport}
      />
      <main className="workspace">
        <NodePalette templates={templates} />
        <div className="center-column">
          <div className="editor-split">
            <GraphCanvas
              state={state}
              templates={lookup}
              dispatch={dispatch}
              onRequestGroup={() => dispatch({ type: 'group-selected', label: 'group' })}
            />
            <PreviewPane
              html={previewHtml}
              onError={(entry) => {
                const mapped = mapRuntimeError(entry.text, entry.text, result?.sourceMap || []);
                const line = mapped.generatedLine !== null ? Math.max(1, mapped.generatedLine - previewLineOffset) : null;
                const node = line ? result?.sourceMap.filter((s) => s.generatedLine <= line).pop() : null;
                dispatch({ type: 'set-preview', error: { ...entry, text: `${entry.text}${node ? `\n映射节点: ${node.nodeId}` : ''}`, nodeId: node?.nodeId } });
              }}
            />
          </div>
          <BottomPanel
            state={state}
            code={result?.code || ''}
            imports={result?.imports || []}
            lineCount={result?.lineCount || 0}
            estimatedBundleBytes={result?.estimatedBundleBytes || 0}
            sourceMap={result?.sourceMap || []}
            generationError={generationError}
            onSelectNode={(id) => dispatch({ type: 'select-node', id })}
            onSetTab={(tab) => dispatch({ type: 'set-tab', tab })}
            onImportDataTable={(name, values) => dispatch({ type: 'set-data-table', name, values })}
          />
        </div>
        <PropertiesPanel
          node={selectedNode}
          template={selectedNode ? lookup[selectedNode.type] : null}
          engine={state.graph.engine}
          onChange={(key, value) => dispatch({ type: 'set-config', id: selectedNode!.id, key, value })}
        />
      </main>
    </div>
  );
}
