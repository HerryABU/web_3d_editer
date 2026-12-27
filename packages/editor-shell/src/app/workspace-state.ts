import {
  addPage, addTextBlock, applySlideLayout, canApplySlideLayout, createBlankProject, createProject, duplicateBlock,
  duplicatePage, findPage, findProjectTemplate, frameworkDescriptor, modeDescriptor, moveBlock, movePage, removeBlock,
  removePage, reorderBlock, reorderPage, resolveEntryPageId, updateBlock, updateLevelConfig, updatePage, withEntryPage,
  withFramework, withMode, withPages, withVariable,
  type BlockType, type GameLevelConfig, type PageDocument, type PageKind, type ProjectDocument, type ProjectMode,
  type OutputMode, type SlideLayoutId, type SourceFile, type TextBlock, type UiFramework,
} from '@web3d/project-model';
import {
  commitHistory, createHistory, redoHistory, undoHistory,
  type GizmoMode, type HistoryState, type SceneDocument, type ViewportEngine, type ViewportProjection,
} from '@web3d/scene-model';

export interface ConsoleEntry {
  level: 'info' | 'error';
  text: string;
  entityId?: string;
}

export type WorkspaceLeftTab = 'scene' | 'pages';
export type WorkspaceCenterView = 'viewport' | 'pages';
export type WorkspaceRightTab = 'inspector' | 'page' | 'blueprint';
export type WorkspaceBottomTab = 'code' | 'project' | 'console' | 'data';

export interface WorkspaceState {
  history: HistoryState<ProjectDocument>;
  selectedEntityId: string | null;
  selectedBlueprintId: string | null;
  selectedPageId: string | null;
  selectedBlockId: string | null;
  leftTab: WorkspaceLeftTab;
  centerView: WorkspaceCenterView;
  rightTab: WorkspaceRightTab;
  bottomTab: WorkspaceBottomTab;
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
  | { type: 'rename-project'; name: string }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'select-entity'; id: string | null }
  | { type: 'select-blueprint'; id: string | null }
  | { type: 'select-page'; id: string }
  | { type: 'select-block'; id: string | null }
  | { type: 'set-left-tab'; tab: WorkspaceLeftTab }
  | { type: 'set-center-view'; view: WorkspaceCenterView }
  | { type: 'set-right-tab'; tab: WorkspaceRightTab }
  | { type: 'set-bottom-tab'; tab: WorkspaceBottomTab }
  | { type: 'set-mode'; mode: ProjectMode }
  | { type: 'set-framework'; framework: UiFramework }
  | { type: 'new-project'; engine: ViewportEngine }
  | { type: 'create-from-template'; templateId: string; framework: UiFramework; engine: ViewportEngine }
  | { type: 'load-project'; project: ProjectDocument }
  | { type: 'apply-layout'; pageId: string; layoutId: SlideLayoutId }
  | { type: 'reorder-page'; pageId: string; toIndex: number }
  | { type: 'add-page'; kind?: PageKind; afterId?: string | null }
  | { type: 'duplicate-page'; pageId: string }
  | { type: 'remove-page'; pageId: string }
  | { type: 'move-page'; pageId: string; direction: -1 | 1 }
  | { type: 'update-page'; pageId: string; patch: Partial<Pick<PageDocument, 'title' | 'subtitle' | 'kind'>> }
  | { type: 'update-level'; pageId: string; patch: Partial<GameLevelConfig> }
  | { type: 'set-game-entry'; pageId: string | null }
  | { type: 'add-block'; pageId: string; blockType: BlockType; afterBlockId?: string | null; patch?: Partial<TextBlock> }
  | { type: 'set-project-variable'; name: string; value: number }
  | { type: 'set-source-files'; files: SourceFile[] }
  | { type: 'set-output-mode'; mode: OutputMode }
  | { type: 'update-block'; pageId: string; blockId: string; patch: Partial<TextBlock> }
  | { type: 'remove-block'; pageId: string; blockId: string }
  | { type: 'duplicate-block'; pageId: string; blockId: string }
  | { type: 'move-block'; pageId: string; blockId: string; direction: -1 | 1 }
  | { type: 'reorder-block'; pageId: string; blockId: string; toIndex: number }
  | { type: 'set-gizmo'; mode: GizmoMode }
  | { type: 'set-projection'; view: ViewportProjection }
  | { type: 'toggle-wireframe' }
  | { type: 'set-playing'; playing: boolean }
  | { type: 'set-preview'; html: string | null; lineOffset?: number }
  | { type: 'log'; entry: ConsoleEntry };

/**
 * 页面设计与 3D 场景设计是两个独立页面：新建项目 / 切换模式后先落到空白页面设计视图，
 * 3D 模型与运动在独立的「3D 设计」页面摆好后，再通过「插入 3D 演示」嵌入页面。
 */
export function prefersPages(_mode: ProjectMode): boolean {
  return true;
}

function appendLog(state: WorkspaceState, text: string, level: 'info' | 'error' = 'info'): ConsoleEntry[] {
  return [...state.console.slice(-200), { level, text }];
}

/** 撤销 / 切模式 / 加载后校正选择，保证引用仍然存在。 */
function reconcileSelection(
  state: Pick<WorkspaceState, 'selectedEntityId' | 'selectedBlueprintId' | 'selectedPageId' | 'selectedBlockId'>,
  project: ProjectDocument,
): Pick<WorkspaceState, 'selectedEntityId' | 'selectedBlueprintId' | 'selectedPageId' | 'selectedBlockId'> {
  const page = project.pages.find((item) => item.id === state.selectedPageId) || project.pages[0] || null;
  const entityId = state.selectedEntityId && project.scene.entities[state.selectedEntityId] ? state.selectedEntityId : null;
  const blueprintId = state.selectedBlueprintId && project.scene.blueprints[state.selectedBlueprintId] ? state.selectedBlueprintId : null;
  const blockId = page && state.selectedBlockId && page.blocks.some((block) => block.id === state.selectedBlockId) ? state.selectedBlockId : null;
  return { selectedEntityId: entityId, selectedBlueprintId: blueprintId, selectedPageId: page ? page.id : null, selectedBlockId: blockId };
}

export function createWorkspaceState(
  engine: ViewportEngine = 'threejs',
  options: { mode?: ProjectMode; framework?: UiFramework; project?: ProjectDocument } = {},
): WorkspaceState {
  const project = options.project || createBlankProject({ engine, mode: options.mode || 'project', framework: options.framework || 'react' });
  const pagesFirst = prefersPages(project.mode);
  const base: WorkspaceState = {
    history: createHistory(project),
    selectedEntityId: 'e_sphere',
    selectedBlueprintId: 'bp_orbit_physics',
    selectedPageId: project.pages[0]?.id || null,
    selectedBlockId: null,
    leftTab: pagesFirst ? 'pages' : 'scene',
    centerView: pagesFirst ? 'pages' : 'viewport',
    rightTab: pagesFirst ? 'page' : 'inspector',
    bottomTab: 'code',
    gizmoMode: 'translate',
    projection: 'perspective',
    wireframe: false,
    playing: false,
    previewHtml: null,
    previewLineOffset: 0,
    console: [{
      level: 'info',
      text: `已加载 ${project.scene.engine === 'threejs' ? 'Three.js' : 'Babylon.js'} · ${modeDescriptor(project.mode).label} · ${frameworkDescriptor(project.framework).label}（${project.pages.length} 页，空白页起步）`,
    }],
    lastCommitAt: 0,
  };
  return { ...base, ...reconcileSelection(base, project) };
}

function commitProject(
  state: WorkspaceState, project: ProjectDocument, label: string, coalesce = false,
): WorkspaceState {
  const now = Date.now();
  const canCoalesce = coalesce && state.history.label === label && now - state.lastCommitAt < 600;
  const history = canCoalesce
    ? { ...state.history, present: project, label, future: [] }
    : commitHistory(state.history, project, label);
  return { ...state, history, lastCommitAt: now, ...reconcileSelection(state, project) };
}

function applyPages(
  state: WorkspaceState,
  pages: PageDocument[],
  label: string,
  options: { coalesce?: boolean; selectPageId?: string | null; selectBlockId?: string | null } = {},
): WorkspaceState {
  const base = withPages(state.history.present, pages);
  const project = base.entryPageId && !pages.some((page) => page.id === base.entryPageId && page.kind === 'level')
    ? withEntryPage(base, null) : base;
  const next = commitProject(state, project, label, options.coalesce);
  const desired = {
    ...next,
    selectedPageId: options.selectPageId !== undefined ? options.selectPageId : next.selectedPageId,
    selectedBlockId: options.selectBlockId !== undefined ? options.selectBlockId : next.selectedBlockId,
  };
  return { ...desired, ...reconcileSelection(desired, project) };
}

export function workspaceReducer(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  const project = state.history.present;
  switch (action.type) {
    case 'commit-scene': {
      if (action.scene === project.scene) return state;
      return commitProject(state, { ...project, scene: action.scene }, action.label, Boolean(action.coalesce));
    }
    case 'rename-project': {
      const next = { ...project, name: action.name, scene: { ...project.scene, name: action.name } };
      return commitProject({ ...state, playing: false }, next, '重命名项目', true);
    }
    case 'undo': {
      const history = undoHistory(state.history);
      if (history === state.history) return state;
      return { ...state, history, playing: false, ...reconcileSelection(state, history.present) };
    }
    case 'redo': {
      const history = redoHistory(state.history);
      if (history === state.history) return state;
      return { ...state, history, playing: false, ...reconcileSelection(state, history.present) };
    }
    case 'select-entity':
      return { ...state, selectedEntityId: action.id, rightTab: action.id ? 'inspector' : state.rightTab };
    case 'select-blueprint':
      return { ...state, selectedBlueprintId: action.id, rightTab: 'blueprint' };
    case 'select-page':
      if (!findPage(project.pages, action.id)) return state;
      return {
        ...state,
        selectedPageId: action.id,
        selectedBlockId: null,
        rightTab: 'page',
        centerView: state.centerView === 'pages' || prefersPages(project.mode) ? 'pages' : state.centerView,
      };
    case 'select-block':
      return { ...state, selectedBlockId: action.id };
    case 'set-left-tab':
      return { ...state, leftTab: action.tab };
    case 'set-center-view':
      return { ...state, centerView: action.view };
    case 'set-right-tab':
      return { ...state, rightTab: action.tab };
    case 'set-bottom-tab':
      return { ...state, bottomTab: action.tab };
    case 'set-mode': {
      if (project.mode === action.mode) return state;
      const next = withMode(project, action.mode);
      const committed = commitProject(
        { ...state, playing: false, previewHtml: null, selectedBlockId: null, rightTab: state.rightTab === 'blueprint' ? 'inspector' : state.rightTab },
        next,
        `切换模式 → ${modeDescriptor(action.mode).label}`,
      );
      const pagesFirst = prefersPages(action.mode);
      return {
        ...committed,
        leftTab: pagesFirst ? 'pages' : 'scene',
        centerView: pagesFirst ? 'pages' : 'viewport',
        rightTab: pagesFirst ? 'page' : (state.rightTab === 'blueprint' ? 'inspector' : state.rightTab),
        selectedPageId: next.pages[0]?.id || null,
        console: appendLog(state, `项目模式已切换为「${modeDescriptor(action.mode).label}」：${modeDescriptor(action.mode).summary}`),
      };
    }
    case 'set-framework': {
      if (project.framework === action.framework) return state;
      const next = withFramework(project, action.framework);
      const committed = commitProject(state, next, `切换动态文本框架 → ${frameworkDescriptor(action.framework).label}`);
      return { ...committed, console: appendLog(state, `动态文本 / 交互界面框架：${frameworkDescriptor(action.framework).label} ${frameworkDescriptor(action.framework).version}`) };
    }
    case 'new-project': {
      const fresh = createBlankProject({ engine: action.engine, mode: project.mode, framework: project.framework, name: project.name });
      return {
        ...createWorkspaceState(action.engine, { project: fresh }),
        console: appendLog(state, `已用 ${action.engine === 'threejs' ? 'Three.js' : 'Babylon.js'} 重新创建空白页面（游戏入口需重新定义）`),
      };
    }
    case 'create-from-template': {
      const template = findProjectTemplate(action.templateId);
      if (!template) return state;
      const fresh = createProject({
        engine: action.engine, framework: action.framework, templateId: template.id, name: template.suggestedName,
      });
      const base = createWorkspaceState(action.engine, { project: fresh });
      const pagesFirst = prefersPages(fresh.mode);
      const text = `已从模板「${template.label}」创建项目（${fresh.pages.length} 页 · ${frameworkDescriptor(fresh.framework).label}${action.engine === 'threejs' ? ' · Three.js' : ' · Babylon.js'}）`;
      return {
        ...base,
        leftTab: pagesFirst ? 'pages' : 'scene',
        centerView: pagesFirst ? 'pages' : 'viewport',
        rightTab: pagesFirst ? 'page' : 'inspector',
        console: [...base.console, { level: 'info', text }],
      };
    }
    case 'apply-layout': {
      const target = findPage(project.pages, action.pageId);
      if (!target || !canApplySlideLayout(target)) return state;
      const pages = applySlideLayout(project.pages, action.pageId, action.layoutId);
      if (pages === project.pages) return state;
      return applyPages(state, pages, '套用版式', { selectBlockId: null });
    }
    case 'reorder-page': {
      const pages = reorderPage(project.pages, action.pageId, action.toIndex);
      if (pages === project.pages) return state;
      return applyPages(state, pages, '拖拽调整页面顺序', { selectPageId: action.pageId });
    }
    case 'load-project':
      return {
        ...createWorkspaceState(action.project.scene.engine, { project: action.project }),
        console: appendLog(state, `已加载项目 ${action.project.name}（${modeDescriptor(action.project.mode).label} · ${action.project.pages.length} 页）`),
      };
    case 'add-page': {
      const added = addPage(project.pages, { kind: action.kind, afterId: action.afterId });
      return applyPages({ ...state, rightTab: 'page' }, added.pages, '新建页面', {
        selectPageId: added.page.id, selectBlockId: null,
      });
    }
    case 'duplicate-page': {
      const copied = duplicatePage(project.pages, action.pageId);
      if (!copied.page) return state;
      return applyPages(state, copied.pages, '复制页面', { selectPageId: copied.page.id, selectBlockId: null });
    }
    case 'remove-page': {
      if (project.pages.length <= 1) return state;
      const pages = removePage(project.pages, action.pageId);
      return applyPages(state, pages, '删除页面', { selectPageId: pages[0]?.id || null, selectBlockId: null });
    }
    case 'move-page':
      return applyPages(state, movePage(project.pages, action.pageId, action.direction), '调整页面顺序');
    case 'update-page':
      return applyPages(state, updatePage(project.pages, action.pageId, action.patch), '编辑页面信息', { coalesce: true });
    case 'update-level':
      return applyPages(state, updateLevelConfig(project.pages, action.pageId, action.patch), '修改关卡配置', { coalesce: true });
    case 'set-game-entry': {
      const next = withEntryPage(project, action.pageId);
      if (next === project) return state;
      const committed = commitProject(state, next, action.pageId === null ? '清除游戏入口' : '设为游戏入口');
      const page = action.pageId ? next.pages.find((item) => item.id === action.pageId) : null;
      return {
        ...committed,
        console: appendLog(state, page ? `游戏入口已设为「${page.title}」：导出项目将从这一关开始` : '已清除游戏入口'),
      };
    }
    case 'add-block': {
      const added = addTextBlock(project.pages, action.pageId, action.blockType, action.afterBlockId, action.patch);
      if (!added.block) return state;
      const label = action.blockType === 'formula' ? '插入公式块'
        : action.blockType === 'scene3d' ? '插入 3D 演示'
          : action.blockType === 'textbox' ? '插入文本框' : '添加文本块';
      return applyPages(state, added.pages, label, { selectBlockId: added.block.id });
    }
    case 'set-project-variable': {
      const next = withVariable(project, action.name, action.value);
      if (next === project) return state;
      return commitProject(state, next, `修改变量 ${action.name.trim()}`, true);
    }
    case 'set-source-files':
      return commitProject(state, { ...project, sourceFiles: action.files }, '编辑原始源码', true);
    case 'set-output-mode':
      return commitProject(state, { ...project, outputMode: action.mode }, `切换成品形态为 ${action.mode === 'spa' ? 'SPA' : '多 HTML'}`);
    case 'update-block':
      return applyPages(state, updateBlock(project.pages, action.pageId, action.blockId, action.patch), '编辑文本块', { coalesce: true });
    case 'remove-block':
      return applyPages(state, removeBlock(project.pages, action.pageId, action.blockId), '删除文本块', { selectBlockId: null });
    case 'duplicate-block': {
      const copied = duplicateBlock(project.pages, action.pageId, action.blockId);
      if (!copied.block) return state;
      return applyPages(state, copied.pages, '复制文本块', { selectBlockId: copied.block.id });
    }
    case 'move-block':
      return applyPages(state, moveBlock(project.pages, action.pageId, action.blockId, action.direction), '调整文本块顺序');
    case 'reorder-block': {
      const pages = reorderBlock(project.pages, action.pageId, action.blockId, action.toIndex);
      if (pages === project.pages) return state;
      return applyPages(state, pages, '拖拽调整文本块顺序');
    }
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
      return { ...state, console: appendLog(state, action.entry.text, action.entry.level) };
    default:
      return state;
  }
}
