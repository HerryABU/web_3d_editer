import type {
  BlockType, OutputMode, PageDocument, ProjectDocument, ProjectMode, SlideLayoutDescriptor, TextBlock, UiFramework,
} from '@web3d/project-model';
import type { ViewportEngine, ViewportProjection } from '@web3d/scene-model';
import type { HtmlExportChoice } from '../../app/html-export.ts';
import type { MotionCommandFeedback } from '../commands/MotionCommandBar.tsx';
import type { PrefabSpec } from '../AssetsPanel.tsx';
import type { ThemeMode } from '../../theme/theme-mode.ts';
import type { OfficeDrawerId } from './catalog.ts';

export interface OfficeRibbonActions {
  project: ProjectDocument;
  page: PageDocument | null;
  selectedBlock: TextBlock | null;
  selectedEntityId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  playing: boolean;
  canExportPdf: boolean;
  theme: ThemeMode;
  onUndo: () => void;
  onRedo: () => void;
  onNewProject: (engine: ViewportEngine) => void;
  onCreateFromTemplate: (templateId: string, framework: UiFramework, engine: ViewportEngine) => void;
  onModeChange: (mode: ProjectMode) => void;
  onFrameworkChange: (framework: UiFramework) => void;
  onLoad: () => void;
  onSave: () => void;
  onToggleTheme: () => void;
  onAddBlock: (type: BlockType, patch?: Partial<TextBlock>) => void;
  onUpdateBlock: (blockId: string, patch: Partial<TextBlock>) => void;
  onRemoveBlock: (blockId: string) => void;
  onDuplicateBlock: (blockId: string) => void;
  onApplyLayout: (layoutId: SlideLayoutDescriptor['id']) => void;
  onSetVariable: (name: string, value: number) => void;
  onUpdatePage: (patch: Partial<Pick<PageDocument, 'title' | 'subtitle' | 'kind' | 'canvas'>>) => void;
  onOutputMode: (mode: OutputMode) => void;
  onRunMotion: (input: string) => MotionCommandFeedback;
  onCreateBlueprint: () => void;
  onSelectBlueprint: (id: string) => void;
  onOpenDrawer: (drawer: OfficeDrawerId | null) => void;
  activeDrawer: OfficeDrawerId | null;
  onSpawnPrefab: (prefab: PrefabSpec) => void;
  /** GeoGebra 式投放参数图形并打开独立 3D 编辑窗口 */
  onDropGeo3d: (presetId: string, overrides: Record<string, number>) => void;
  onGizmo: (mode: 'translate' | 'rotate' | 'scale') => void;
  onProjection: (view: ViewportProjection) => void;
  onToggleWireframe: () => void;
  onFocus: () => void;
  onOpenViewport: () => void;
  onOpenSceneWindow: () => void;
  onOpenPages: () => void;
  onPlay: () => void;
  onStop: () => void;
  onExportHtml: (choice: HtmlExportChoice) => void;
  onExportPdf: () => void;
  onExportGgb: () => void;
  onExportZip: () => void;
  onLog: (text: string, level?: 'info' | 'error') => void;
}

export type { OfficeDrawerId };
