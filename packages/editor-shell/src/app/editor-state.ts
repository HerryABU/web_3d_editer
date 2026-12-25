import { getTemplateLookup } from '@web3d/codegen-templates';
import { tryConnect, type EngineId, type GraphDocument, type NodeInstance, type PortRef, type ValidationIssue } from '@web3d/graph-model';

export interface ConsoleEntry {
  level: 'info' | 'error';
  text: string;
  nodeId?: string;
}

export interface EditorState {
  graph: GraphDocument;
  selectedNodeId: string | null;
  selectedNodeIds: string[];
  connectingFrom: PortRef | null;
  bottomTab: 'code' | 'console' | 'data';
  issue: ValidationIssue | null;
  console: ConsoleEntry[];
  previewKey: number;
}

export type EditorAction =
  | { type: 'add-node'; nodeType: string; position: { x: number; y: number } }
  | { type: 'move-node'; id: string; position: { x: number; y: number } }
  | { type: 'connect'; from: PortRef; to: PortRef }
  | { type: 'remove-edge'; id: string }
  | { type: 'remove-node'; id: string }
  | { type: 'set-config'; id: string; key: string; value: string | number | boolean }
  | { type: 'select-node'; id: string | null }
  | { type: 'select-area'; ids: string[] }
  | { type: 'group-selected'; label: string }
  | { type: 'set-name'; name: string }
  | { type: 'new-project'; engine: EngineId; name: string }
  | { type: 'load-graph'; graph: GraphDocument }
  | { type: 'set-preview'; error?: ConsoleEntry }
  | { type: 'set-issue'; issue: ValidationIssue | null }
  | { type: 'set-tab'; tab: EditorState['bottomTab'] }
  | { type: 'set-data-table'; name: string; values: number[] };

export function createInitialState(engine: EngineId = 'threejs'): EditorState {
  return {
    graph: {
      schemaVersion: 1,
      engine,
      name: 'demo-scene',
      nodes: [
        { id: 'n_sphere', type: 'geometry-sphere', position: { x: 60, y: 120 }, config: { radius: 1 } },
        { id: 'n_orbit', type: 'motion-orbit', position: { x: 320, y: 40 }, config: { radius: 8, speed: 0.6, autoRotate: true } },
        { id: 'n_body', type: 'physics-rigid-body', position: { x: 320, y: 220 }, config: { mass: 1, shape: 'auto' } },
        { id: 'n_force', type: 'physics-force', position: { x: 580, y: 220 }, config: { force: 'sin(t) * 2', axis: 'y' } },
        { id: 'n_step', type: 'physics-step', position: { x: 840, y: 220 }, config: { fixedDtSteps: 240 } },
      ],
      edges: [
        { id: 'e1', from: { nodeId: 'n_sphere', portId: 'mesh' }, to: { nodeId: 'n_orbit', portId: 'target' } },
        { id: 'e2', from: { nodeId: 'n_sphere', portId: 'mesh' }, to: { nodeId: 'n_body', portId: 'mesh' } },
        { id: 'e3', from: { nodeId: 'n_body', portId: 'body' }, to: { nodeId: 'n_force', portId: 'body' } },
        { id: 'e4', from: { nodeId: 'n_force', portId: 'body' }, to: { nodeId: 'n_step', portId: 'body' } },
      ],
    },
    selectedNodeId: null,
    selectedNodeIds: [],
    connectingFrom: null,
    bottomTab: 'code',
    issue: null,
    console: [{ level: 'info', text: '项目已就绪，已载入示例节点图（球体 + 环绕运动 + 刚体 + 力 + 步进）' }],
    previewKey: 0,
  };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'add-node': {
      const templates = getTemplateLookup(state.graph.engine);
      const descriptor = templates[action.nodeType];
      if (!descriptor) return state;
      const node: NodeInstance = {
        id: `n_${action.nodeType.replace(/[^a-z0-9]/g, '_')}_${Date.now().toString(36).slice(-4)}`,
        type: action.nodeType,
        position: action.position,
        config: Object.fromEntries(Object.entries(descriptor.configSchema).map(([k, v]) => [k, v.default])),
      };
      return { ...state, graph: { ...state.graph, nodes: [...state.graph.nodes, node] }, selectedNodeId: node.id, selectedNodeIds: [node.id] };
    }
    case 'move-node':
      return {
        ...state,
        graph: {
          ...state.graph,
          nodes: state.graph.nodes.map((n) => (n.id === action.id ? { ...n, position: action.position } : n)),
        },
      };
    case 'connect': {
      const templates = getTemplateLookup(state.graph.engine);
      const { graph, issue } = tryConnect(state.graph, action.from, action.to, templates);
      const entry: ConsoleEntry | undefined = issue ? { level: 'error', text: issue.message, nodeId: action.from.nodeId } : undefined;
      return {
        ...state,
        graph,
        issue: issue || null,
        connectingFrom: null,
        console: entry ? [...state.console, entry] : state.console,
      };
    }
    case 'remove-edge':
      return { ...state, graph: { ...state.graph, edges: state.graph.edges.filter((e) => e.id !== action.id) } };
    case 'remove-node':
      return {
        ...state,
        graph: {
          ...state.graph,
          nodes: state.graph.nodes.filter((n) => n.id !== action.id),
          edges: state.graph.edges.filter((e) => e.from.nodeId !== action.id && e.to.nodeId !== action.id),
        },
        selectedNodeId: state.selectedNodeId === action.id ? null : state.selectedNodeId,
        selectedNodeIds: state.selectedNodeIds.filter((id) => id !== action.id),
      };
    case 'set-config':
      return {
        ...state,
        graph: {
          ...state.graph,
          nodes: state.graph.nodes.map((n) => (n.id === action.id ? { ...n, config: { ...n.config, [action.key]: action.value } } : n)),
        },
      };
    case 'select-node':
      return { ...state, selectedNodeId: action.id, selectedNodeIds: action.id ? [action.id] : [] };
    case 'select-area':
      return { ...state, selectedNodeIds: action.ids, selectedNodeId: action.ids.length === 1 ? action.ids[0] : null };
    case 'group-selected': {
      if (state.selectedNodeIds.length < 2) return state;
      const groupId = `g_${Date.now().toString(36)}`;
      const groups = [...(state.graph.groups || []), { id: groupId, labelKey: action.label, nodeIds: state.selectedNodeIds }];
      const nodes = state.graph.nodes.map((n) => (state.selectedNodeIds.includes(n.id) ? { ...n, groupId } : n));
      return { ...state, graph: { ...state.graph, nodes, groups } };
    }
    case 'set-name':
      return { ...state, graph: { ...state.graph, name: action.name } };
    case 'new-project':
      return { ...createInitialState(action.engine), graph: { schemaVersion: 1, engine: action.engine, name: action.name, nodes: [], edges: [] }, console: [{ level: 'info', text: `已创建 ${action.engine} 项目` }] };
    case 'load-graph':
      return { ...createInitialState(action.graph.engine), graph: action.graph, console: [{ level: 'info', text: `已加载项目 ${action.graph.name}` }] };
    case 'set-preview':
      return { ...state, previewKey: state.previewKey + 1, console: action.error ? [...state.console, action.error] : state.console };
    case 'set-issue':
      return { ...state, issue: action.issue };
    case 'set-tab':
      return { ...state, bottomTab: action.tab };
    case 'set-data-table':
      return { ...state, graph: { ...state.graph, dataTables: { ...(state.graph.dataTables || {}), [action.name]: action.values } } };
    default:
      return state;
  }
}
