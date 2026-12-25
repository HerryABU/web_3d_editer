import {
  commitHistory, createDefaultScene, createHistory, redoHistory, undoHistory,
  type GizmoMode, type SceneDocument, type ViewportEngine, type ViewportProjection,
} from '@web3d/scene-model';

export interface ConsoleEntry {
  level: 'info' | 'error';
  text: string;
  entityId?: string;
}

export interface WorkspaceState {
  history: ReturnType<typeof createHistory>;
  selectedEntityId: string | null;
  selectedBlueprintId: string | null;
  rightTab: 'inspector' | 'blueprint';
  bottomTab: 'code' | 'console' | 'data';
  gizmoMode: GizmoMode;
  projection: ViewportProjection;
  wireframe: boolean;
  playing: boolean;
  previewHtml: string | null;
  previewLineOffset: number;
  console: ConsoleEntry[];
  lastCommitAt: number;
}

export type WorkspaceAction =
  | { type: 'commit-scene'; scene: SceneDocument; label: string; coalesce?: boolean }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'select-entity'; id: string | null }
  | { type: 'select-blueprint'; id: string | null }
  | { type: 'set-right-tab'; tab: WorkspaceState['rightTab'] }
  | { type: 'set-bottom-tab'; tab: WorkspaceState['bottomTab'] }
  | { type: 'set-gizmo'; mode: GizmoMode }
  | { type: 'set-projection'; view: ViewportProjection }
  | { type: 'toggle-wireframe' }
  | { type: 'set-playing'; playing: boolean }
  | { type: 'set-preview'; html: string | null; lineOffset?: number }
  | { type: 'log'; entry: ConsoleEntry }
  | { type: 'load-scene'; scene: SceneDocument }
  | { type: 'new-scene'; engine: ViewportEngine };

export function createWorkspaceState(engine: ViewportEngine = 'threejs'): WorkspaceState {
  const scene = createDefaultScene(engine);
  return {
    history: createHistory(scene),
    selectedEntityId: 'e_sphere',
    selectedBlueprintId: 'bp_orbit_physics',
    rightTab: 'inspector',
    bottomTab: 'code',
    gizmoMode: 'translate',
    projection: 'perspective',
    wireframe: false,
    playing: false,
    previewHtml: null,
    previewLineOffset: 0,
    console: [{ level: 'info', text: `已加载 ${engine === 'threejs' ? 'Three.js' : 'Babylon.js'} 场景，包含层级树、组件与行为蓝图` }],
    lastCommitAt: 0,
  };
}

export function workspaceReducer(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case 'commit-scene': {
      const now = Date.now();
      const coalesce = action.coalesce && state.history.label === action.label && now - state.lastCommitAt < 600;
      const history = coalesce
        ? { ...state.history, present: action.scene, label: action.label, future: [] }
        : commitHistory(state.history, action.scene, action.label);
      return { ...state, history, lastCommitAt: now };
    }
    case 'undo':
      return { ...state, history: undoHistory(state.history), playing: false };
    case 'redo':
      return { ...state, history: redoHistory(state.history), playing: false };
    case 'select-entity':
      return { ...state, selectedEntityId: action.id, rightTab: action.id ? 'inspector' : state.rightTab };
    case 'select-blueprint':
      return { ...state, selectedBlueprintId: action.id, rightTab: 'blueprint' };
    case 'set-right-tab':
      return { ...state, rightTab: action.tab };
    case 'set-bottom-tab':
      return { ...state, bottomTab: action.tab };
    case 'set-gizmo':
      return { ...state, gizmoMode: action.mode };
    case 'set-projection':
      return { ...state, projection: action.view };
    case 'toggle-wireframe':
      return { ...state, wireframe: !state.wireframe };
    case 'set-playing':
      return { ...state, playing: action.playing, previewHtml: action.playing ? state.previewHtml : null };
    case 'set-preview':
      return { ...state, previewHtml: action.html, previewLineOffset: action.lineOffset || 0 };
    case 'log':
      return { ...state, console: [...state.console.slice(-200), action.entry] };
    case 'load-scene':
      return {
        ...createWorkspaceState(action.scene.engine),
        history: createHistory(action.scene),
        console: [{ level: 'info', text: `已加载场景 ${action.scene.name}` }],
      };
    case 'new-scene':
      return createWorkspaceState(action.engine);
    default:
      return state;
  }
}
