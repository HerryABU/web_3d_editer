import { useState } from 'react';
import { getTemplateLookup } from '@web3d/codegen-templates';
import { templatesForEngine, tryConnect, type GraphDocument, type PortRef } from '@web3d/graph-model';
import { GraphCanvas } from '../canvas/GraphCanvas.tsx';
import { NodePalette } from './NodePalette.tsx';
import { t } from '../app/localization.ts';

export interface BlueprintPanelProps {
  blueprintId: string | null;
  graph: GraphDocument;
  onChange: (graph: GraphDocument, label: string) => void;
  onLog: (text: string, level?: 'info' | 'error') => void;
}

export function BlueprintPanel({ blueprintId, graph, onChange, onLog }: BlueprintPanelProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  if (!blueprintId) return <div className="inspector-empty">请从资源面板选择一个行为蓝图</div>;

  const lookup = getTemplateLookup(graph.engine);
  const templates = templatesForEngine(lookup, graph.engine);
  const selectedNode = graph.nodes.find((n) => n.id === selectedNodeId) || null;
  const template = selectedNode ? lookup[selectedNode.type] : null;

  const apply = (next: GraphDocument, label: string) => onChange(next, label);

  return (
    <div className="blueprint-workspace">
      <NodePalette templates={templates} />
      <GraphCanvas
        graph={graph}
        templates={lookup}
        selectedNodeId={selectedNodeId}
        selectedNodeIds={selectedNodeIds}
        onAddNode={(nodeType, position) => {
          const descriptor = lookup[nodeType];
          if (!descriptor) return;
          const id = `bp_${nodeType}_${Date.now().toString(36).slice(-4)}`;
          const config = Object.fromEntries(Object.entries(descriptor.configSchema).map(([k, v]) => [k, v.default]));
          apply({ ...graph, nodes: [...graph.nodes, { id, type: nodeType, position, config }] }, '添加蓝图节点');
          setSelectedNodeId(id);
        }}
        onMoveNode={(id, position) => apply({
          ...graph,
          nodes: graph.nodes.map((n) => (n.id === id ? { ...n, position } : n)),
        }, '移动蓝图节点')}
        onConnect={(from: PortRef, to: PortRef) => {
          const result = tryConnect(graph, from, to, lookup);
          if (result.issue) {
            onLog(result.issue.message, 'error');
            return;
          }
          apply(result.graph, '连接蓝图节点');
        }}
        onRemoveEdge={(id) => apply({ ...graph, edges: graph.edges.filter((e) => e.id !== id) }, '删除连线')}
        onRemoveNode={(id) => apply({
          ...graph,
          nodes: graph.nodes.filter((n) => n.id !== id),
          edges: graph.edges.filter((e) => e.from.nodeId !== id && e.to.nodeId !== id),
        }, '删除蓝图节点')}
        onSelectNode={(id) => { setSelectedNodeId(id); setSelectedNodeIds(id ? [id] : []); }}
        onSelectArea={(ids) => { setSelectedNodeIds(ids); setSelectedNodeId(ids.length === 1 ? ids[0] : null); }}
        onGroupSelected={(label) => apply({
          ...graph,
          groups: [...(graph.groups || []), { id: `g_${Date.now().toString(36)}`, labelKey: label, nodeIds: selectedNodeIds }],
        }, '蓝图分组')}
      />
      <aside className="blueprint-properties">
        <div className="panel-heading"><span>{t('ui.properties')}</span></div>
        {selectedNode && template ? (
          <div className="inspector-body">
            <div className="inspector-entity-header">
              <strong>{t(template.labelKey)}</strong>
              <span className="entity-id">{selectedNode.id}</span>
            </div>
            {Object.entries(template.configSchema).map(([key, schema]) => {
              const value = selectedNode.config[key] ?? schema.default;
              return (
                <label className="prop-field" key={key}>
                  <span>{key}</span>
                  {schema.type === 'boolean' ? (
                    <input type="checkbox" checked={Boolean(value)} onChange={(e) => apply({
                      ...graph,
                      nodes: graph.nodes.map((n) => n.id === selectedNode.id ? { ...n, config: { ...n.config, [key]: e.target.checked } } : n),
                    }, '修改蓝图参数')} />
                  ) : schema.type === 'select' ? (
                    <select value={String(value)} onChange={(e) => apply({
                      ...graph,
                      nodes: graph.nodes.map((n) => n.id === selectedNode.id ? { ...n, config: { ...n.config, [key]: e.target.value } } : n),
                    }, '修改蓝图参数')}>
                      {schema.options?.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  ) : (
                    <input
                      type={schema.type === 'number' ? 'number' : 'text'}
                      step="any"
                      value={String(value)}
                      onChange={(e) => apply({
                        ...graph,
                        nodes: graph.nodes.map((n) => n.id === selectedNode.id ? { ...n, config: { ...n.config, [key]: schema.type === 'number' ? Number(e.target.value) : e.target.value } } : n),
                      }, '修改蓝图参数')}
                    />
                  )}
                </label>
              );
            })}
          </div>
        ) : <div className="inspector-empty">选中蓝图节点以编辑参数</div>}
      </aside>
    </div>
  );
}
