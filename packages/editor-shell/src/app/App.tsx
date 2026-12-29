import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { buildPreviewHtml, bundleVirtualFiles, compileGeneratedCode } from '@web3d/preview-runtime';
import {
  GAME_PREVIEW_ENTRY, buildZip, gamePreviewEntrySource, renderDocumentPreviewHtml,
  renderGamePreviewOverlayHtml, renderPagesOverlayHtml,
} from '@web3d/project-codegen';
import { coerceProject, defaultBlockFrame, modeDescriptor, pageKindForMode, type BlockType, type GameLevelConfig, type PageDocument, type SlideLayoutDescriptor, type TextBlock } from '@web3d/project-model';
import { importThirdPartyHtml } from '@web3d/web-source-parser';
import {
  addEntity, defaultComponent, removeEntity, renameEntity, reparentEntity, setComponent,
  toggleVisibility,
  type ComponentType, type SceneDocument, type TransformComponent, type ViewportEngine,
} from '@web3d/scene-model';
import licenses from '../../../../licenses.json';
import { AiGenerationPanel } from '../layout/ai/AiGenerationPanel.tsx';
import { UpdatePanel } from '../layout/update/UpdatePanel.tsx';
import { HtmlAstEditor } from '../layout/ast/HtmlAstEditor.tsx';
import { CodeWorkspace } from '../layout/code/CodeWorkspace.tsx';
import { BottomPanel } from '../layout/BottomPanel.tsx';
import { BlueprintPanel } from '../layout/BlueprintPanel.tsx';
import { HierarchyPanel } from '../layout/HierarchyPanel.tsx';
import { AssetsPanel, type PrefabSpec } from '../layout/AssetsPanel.tsx';
import { InspectorPanel } from '../layout/inspector/InspectorPanel.tsx';
import { PageEditorPanel } from '../layout/page-editor/PageEditorPanel.tsx';
import { PagesPanel } from '../layout/pages/PagesPanel.tsx';
import { SpaStepExplorer } from '../layout/pages/SpaStepExplorer.tsx';
import { PageInspector } from '../layout/pages/PageInspector.tsx';
import { TopBar } from '../layout/TopBar.tsx';
import { OfficeRibbon } from '../layout/ribbon/OfficeRibbon.tsx';
import { buildOfficeCommandCatalog, catalogToDocsLines, type OfficeDrawerId } from '../layout/ribbon/catalog.ts';
import type { OfficeRibbonActions } from '../layout/ribbon/types.ts';
import { ViewportPanel } from '../layout/ViewportPanel.tsx';
import { currentDesktopBridge } from './desktop-bridge.ts';
import { SceneEditorWindow } from './SceneEditorWindow.tsx';
import { downloadBytes, downloadFile } from './download.ts';
import { isGgbBytes, isGgbFileName, loadGgbProject, planGgbExport } from './ggb-io.ts';
import { isPptxBytes, isPptxName, loadPptxProject } from './pptx-import.ts';
import { dropGeo3dShape, updateGeo3dShape } from './geo3d-drop.ts';
import { runSymbolicCommand } from './symbolic-solver.ts';
import {
  HTML_TIER_LABELS, buildHtmlExportArchive, planHtmlExportLive, planPdfExport, pptTransitionLabel, presetLabel,
  type HtmlExportChoice,
} from './html-export.ts';
import { t } from './localization.ts';
import { runMotionCommand } from './motion-commands.ts';
import { useTheme } from '../theme/use-theme.ts';
import {
  createWorkspaceState, workspaceReducer,
} from './workspace-state.ts';
import { useSceneCodegen } from './use-scene-codegen.ts';
import { useProjectCodegen } from './use-project-codegen.ts';

export function App() {
  const [state, dispatch] = useReducer(workspaceReducer, undefined, () => createWorkspaceState('threejs'));
  const [focusTick, setFocusTick] = useState(0);
  const [officeDrawer, setOfficeDrawer] = useState<OfficeDrawerId | null>(null);
  const [sceneWindowOpen, setSceneWindowOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const project = state.history.present;
  const scene = project.scene;
  const mode = modeDescriptor(project.mode);
  const { result, error: generationError } = useSceneCodegen(scene);
  const {
    result: projectResult, error: projectError, blocked: projectBlocked, compiling: projectCompiling,
  } = useProjectCodegen(project);
  const resultRef = useRef(result);
  resultRef.current = result;
  const log = useCallback((text: string, level: 'info' | 'error' = 'info') => dispatch({ type: 'log', entry: { level, text } }), []);
  const desktopBridge = useMemo(() => currentDesktopBridge(), []);

  const commit = useCallback((next: SceneDocument, label: string, coalesce = false) => {
    dispatch({ type: 'commit-scene', scene: next, label, coalesce });
  }, []);

  const openSceneWindow = useCallback(() => {
    if (desktopBridge?.openSceneEditor) {
      void desktopBridge.openSceneEditor(scene, '3D 场景编辑').then((opened) => {
        if (!opened) setSceneWindowOpen(true);
      });
    } else {
      setSceneWindowOpen(true);
    }
  }, [desktopBridge, scene]);

  useEffect(() => {
    if (!desktopBridge?.onSceneEditorCommit) return;
    return desktopBridge.onSceneEditorCommit((next) => {
      if (next && typeof next === 'object') {
        commit(next as SceneDocument, '独立窗口编辑 3D 场景');
        dispatch({ type: 'log', entry: { level: 'info', text: '已保存独立 3D 窗口中的场景修改' } });
      }
    });
  }, [desktopBridge, commit]);

  // 主窗口关闭前提示保存：历史存在未保存编辑时交给浏览器 / Electron 原生确认框。
  useEffect(() => {
    const dirty = state.history.past.length + state.history.future.length > 0;
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [state.history.past.length, state.history.future.length]);

  const selectedEntity = state.selectedEntityId ? scene.entities[state.selectedEntityId] || null : null;
  const activeBlueprint = state.selectedBlueprintId ? scene.blueprints[state.selectedBlueprintId] || null : null;
  const selectedPage = project.pages.find((page) => page.id === state.selectedPageId) || project.pages[0] || null;
  const selectedPageIndex = selectedPage ? project.pages.findIndex((page) => page.id === selectedPage.id) : -1;
  const showViewport = state.centerView === 'viewport' || state.playing;
  const versions = useMemo(() => Object.fromEntries(
    licenses.dependencies
      .filter((d) => ['three', '@babylonjs/core', 'playcanvas', '@dimforge/rapier3d-compat', '@babylonjs/havok'].includes(d.name))
      .map((d) => [d.name, d.version]),
  ), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') return;
      if (event.ctrlKey && event.key.toLowerCase() === 'z') { event.preventDefault(); dispatch({ type: 'undo' }); }
      else if (event.ctrlKey && event.key.toLowerCase() === 'y') { event.preventDefault(); dispatch({ type: 'redo' }); }
      else if (event.key.toLowerCase() === 'q') dispatch({ type: 'set-gizmo', mode: 'translate' });
      else if (event.key.toLowerCase() === 'w') dispatch({ type: 'set-gizmo', mode: 'translate' });
      else if (event.key.toLowerCase() === 'e') dispatch({ type: 'set-gizmo', mode: 'rotate' });
      else if (event.key.toLowerCase() === 'r') dispatch({ type: 'set-gizmo', mode: 'scale' });
      else if (event.key.toLowerCase() === 'f') setFocusTick((n) => n + 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectedPageIdForKeys = selectedPage?.id || null;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey && event.key.toLowerCase() === 'd')) return;
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') return;
      if (!selectedPageIdForKeys || !state.selectedBlockId) return;
      event.preventDefault();
      dispatch({ type: 'duplicate-block', pageId: selectedPageIdForKeys, blockId: state.selectedBlockId });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPageIdForKeys, state.selectedBlockId]);

  useEffect(() => {
    if (!state.playing) return;
    let cancelled = false;
    const run = async () => {
      if (project.mode === 'document') {
        dispatch({ type: 'set-preview', html: renderDocumentPreviewHtml(project), lineOffset: 0 });
        log(`文档 · 幻灯片预览已生成（${project.pages.length} 页 · ${project.framework === 'vue' ? 'Vue 3' : 'React 19'} 导出）`);
        return;
      }
      if (project.mode === 'game') {
        if (!projectResult) {
          if (projectCompiling) return;
          throw new Error(projectError || '独立项目尚未生成');
        }
        if (projectCompiling) return;
        const gameFiles = projectResult.files
          .filter((file) => /^src\/(content|game\/(core|runtime|entry))\.ts$/.test(file.path))
          .map((file) => ({ path: file.path, content: file.content }));
        const bundle = await bundleVirtualFiles(
          [...gameFiles, { path: GAME_PREVIEW_ENTRY, content: gamePreviewEntrySource() }],
          GAME_PREVIEW_ENTRY,
        );
        if (cancelled) return;
        const doc = buildPreviewHtml(scene.engine, bundle.js, renderGamePreviewOverlayHtml(project));
        dispatch({ type: 'set-preview', html: doc.html, lineOffset: doc.lineOffset });
        log(`游戏预览已打包并运行（${bundle.inputs.length} 个模块 · ${(bundle.size / 1024).toFixed(1)} KB · ${project.pages.filter((p) => p.kind === 'level').length} 关）`);
        return;
      }
      const sceneCode = resultRef.current;
      if (!sceneCode) throw new Error(generationError || '场景代码尚未生成');
      const compiled = await compileGeneratedCode(sceneCode.code);
      if (cancelled) return;
      const doc = buildPreviewHtml(scene.engine, compiled.js, renderPagesOverlayHtml(project));
      dispatch({ type: 'set-preview', html: doc.html, lineOffset: doc.lineOffset });
      log(`Play 模式已编译并运行（${compiled.lineCount} 行 TS · ${mode.pageNoun}叠加层已注入）`);
    };
    run().catch((err) => { if (!cancelled) log(`Play 编译失败: ${String(err)}`, 'error'); });
    return () => { cancelled = true; };
  }, [state.playing, project, result, generationError, projectResult, projectError, projectCompiling, log, mode.pageNoun]);

  const handlePlay = () => {
    dispatch({ type: 'set-playing', playing: true });
  };

  const handleMotionCommand = (input: string): { ok: boolean; message: string } => {
    const symbolic = runSymbolicCommand(input);
    if (symbolic) {
      dispatch({ type: 'log', entry: { level: symbolic.ok ? 'info' : 'error', text: symbolic.message } });
      return symbolic;
    }
    const outcome = runMotionCommand(scene, input, state.selectedEntityId);
    if (!outcome.ok) return { ok: false, message: outcome.error };
    commit(outcome.scene, `动作命令：${outcome.label}`);
    dispatch({ type: 'select-entity', id: outcome.entity.id });
    dispatch({ type: 'select-blueprint', id: outcome.blueprintId });
    dispatch({ type: 'log', entry: { level: 'info', text: outcome.message } });
    return { ok: true, message: outcome.message };
  };

  const handleExport = () => {
    try {
      if (projectBlocked || projectError) throw new Error(projectError || '许可证白名单校验未通过');
      if (!projectResult) throw new Error('独立项目尚未生成完成，请稍候再导出');
      const zipFiles = projectResult.files.map((file) => ({
        path: `${projectResult.slug}/${file.path}`,
        content: file.content,
      }));
      downloadBytes(`${projectResult.slug}.zip`, buildZip(zipFiles));
      log(`已导出独立项目 ${projectResult.slug}.zip（${projectResult.files.length} 个文件 · ${(projectResult.totalBytes / 1024).toFixed(1)} KB · ${projectResult.framework === 'vue' ? 'Vue 3' : 'React 19'}）`);
    } catch (err) { log(`导出失败: ${String(err)}`, 'error'); }
  };

  const handleExportHtml = async (choice: HtmlExportChoice) => {
    try {
      const hasSceneStage = project.pages.some((page) => page.blocks.some((block) => block.type === 'scene3d'));
      if (hasSceneStage) log('正在编译 3D 场景并准备 3D HTML（场景代码与 WebGL 运行时将打包进成品）…');
      const plan = await planHtmlExportLive(project, choice);
      if (plan.kind === 'html' && plan.html !== undefined) {
        downloadFile(plan.filename, plan.html, 'text/html;charset=utf-8');
      } else {
        downloadBytes(plan.filename, buildHtmlExportArchive(plan));
      }
      const { result } = plan;
      const packLabel = result.format === 'multi-file' ? `多文件 ${result.files.length} 个` : '单文件';
      const liveLabel = result.liveScene ? ' · 真实 WebGL 舞台' : '';
      const motionLabel = result.transition ? ` · 转场 ${pptTransitionLabel(result.transition)}` : '';
      const ggbLabel = result.ggbScripts > 0 ? ` · GeoGebra 脚本 ${result.ggbScripts}` : '';
      log(`已导出 HTML 成品 ${plan.filename}（${HTML_TIER_LABELS[result.tier]}${liveLabel} · ${packLabel} · ${result.pageCount} 页 · ${(result.totalBytes / 1024).toFixed(1)} KB · 预设 ${presetLabel(result.preset)}${motionLabel}${ggbLabel}）`);
    } catch (err) { log(`导出 HTML 失败: ${String(err)}`, 'error'); }
  };

  const handleExportPdf = async () => {
    try {
      const bridge = currentDesktopBridge();
      if (!bridge?.renderPdf) throw new Error('需要桌面版 Web3D Studio（渲染进程未发现桌面桥的 renderPdf）');
      const plan = planPdfExport(project);
      const raw = await bridge.renderPdf(plan.html, { printBackground: true, preferCssPageSize: true });
      if (!raw || raw.byteLength === 0) throw new Error('桌面壳未返回 PDF 内容');
      const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
      downloadBytes(plan.filename, bytes, 'application/pdf');
      log(`已导出 PDF ${plan.filename}（${plan.pageCount} 页 · ${(bytes.length / 1024).toFixed(1)} KB · Chromium/Skia 矢量）`);
    } catch (err) { log(`导出 PDF 失败: ${String(err)}`, 'error'); }
  };

  const handleSave = () => downloadFile(`${project.name || 'project'}.web3d.json`, JSON.stringify(project, null, 2));
  const handleLoad = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.ggb,.pptx,.html,.htm,application/json,application/zip,text/html';
    input.setAttribute('data-load-input', 'true');
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (isGgbFileName(file.name) || isGgbBytes(bytes)) {
          const outcome = await loadGgbProject(bytes, { engine: scene.engine, framework: project.framework });
          dispatch({ type: 'load-project', project: outcome.project });
          log(outcome.message);
          for (const warning of outcome.warnings) log(`GGB 导入提示：${warning}`);
          return;
        }
        if (isPptxName(file.name) || isPptxBytes(bytes)) {
          const outcome = await loadPptxProject(bytes, file.name, { engine: scene.engine, framework: project.framework });
          dispatch({ type: 'load-project', project: outcome.project });
          log(outcome.message);
          for (const warning of outcome.warnings) log(`PPTX 导入提示：${warning}`);
          return;
        }
        if (/\.html?$/i.test(file.name)) {
          const text = new TextDecoder().decode(bytes);
          const result = importThirdPartyHtml([{ path: file.name, content: text }]);
          dispatch({ type: 'set-source-files', files: result.files });
          setOfficeDrawer('ast');
          log(`已打开第三方 HTML：${file.name} · ${result.stats.htmlNodes} AST 节点 · ${result.editableBlocks.length} 可编辑块`);
          return;
        }
        const raw = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
        const loaded = coerceProject(raw, { framework: project.framework, engine: scene.engine });
        if (!loaded) throw new Error('无法识别的项目文件（既不是项目文档也不是旧版场景）');
        dispatch({ type: 'load-project', project: loaded });
      } catch (err) { log(`加载失败: ${String(err)}`, 'error'); }
    };
    input.click();
  };

  const handleExportGgb = async () => {
    try {
      const outcome = await planGgbExport(project);
      downloadBytes(outcome.filename, outcome.bytes, 'application/octet-stream');
      log(outcome.message);
      for (const warning of outcome.warnings) log(`GGB 导出提示：${warning}`);
    } catch (err) { log(`导出 GGB 失败: ${String(err)}`, 'error'); }
  };

  const spawnPrefab = (prefab: PrefabSpec) => {
    const { scene: next, id } = addEntity(scene, { name: prefab.name, components: prefab.components });
    const overrides = (prefab.overrides || {}) as Record<string, Record<string, unknown>>;
    let updated = next;
    for (const [type, patch] of Object.entries(overrides)) {
      const componentType = type as ComponentType;
      updated = setComponent(updated, id, componentType, {
        ...(updated.entities[id].components[componentType] || defaultComponent(componentType)),
        ...patch,
      } as never);
    }
    commit(updated, `创建 ${prefab.name}`);
    dispatch({ type: 'select-entity', id });
  };

  const handleCreateBlueprint = () => {
    const id = `bp_${Date.now().toString(36)}`;
    const blueprint = {
      schemaVersion: 1 as const, engine: scene.engine, name: `blueprint-${Object.keys(scene.blueprints).length + 1}`,
      nodes: [{ id: 'b_self', type: 'behavior-self', position: { x: 40, y: 80 }, config: {} }],
      edges: [],
    };
    commit({ ...scene, blueprints: { ...scene.blueprints, [id]: blueprint } }, '新建蓝图');
    dispatch({ type: 'select-blueprint', id });
    setOfficeDrawer('blueprints');
  };

  const pageActions = {
    onUpdatePage: (patch: Partial<Pick<PageDocument, 'title' | 'subtitle' | 'kind' | 'canvas'>>) => {
      if (selectedPage) dispatch({ type: 'update-page', pageId: selectedPage.id, patch });
    },
    onUpdateLevel: (patch: Partial<GameLevelConfig>) => {
      if (selectedPage) dispatch({ type: 'update-level', pageId: selectedPage.id, patch });
    },
    onApplyLayout: (layoutId: SlideLayoutDescriptor['id']) => {
      if (selectedPage) dispatch({ type: 'apply-layout', pageId: selectedPage.id, layoutId });
    },
    onSelectBlock: (id: string | null) => dispatch({ type: 'select-block', id }),
    onAddBlock: (blockType: BlockType, patch?: Partial<TextBlock>) => {
      if (!selectedPage) return;
      const finalPatch = patch?.frame ? patch : {
        ...patch,
        frame: defaultBlockFrame(blockType, selectedPage.blocks.length, selectedPage.blocks.reduce((max, block) => Math.max(max, block.frame?.z ?? 0), 0) + 1),
      };
      dispatch({ type: 'add-block', pageId: selectedPage.id, blockType, afterBlockId: state.selectedBlockId, patch: finalPatch });
      if (blockType === 'scene3d') openSceneWindow();
    },
    onSetVariable: (name: string, value: number) => dispatch({ type: 'set-project-variable', name, value }),
    onSetEntryPage: (pageId: string | null) => dispatch({ type: 'set-game-entry', pageId }),
    onUpdateBlock: (blockId: string, patch: Partial<TextBlock>) => {
      if (selectedPage) dispatch({ type: 'update-block', pageId: selectedPage.id, blockId, patch });
    },
    onMoveBlock: (blockId: string, direction: -1 | 1) => {
      if (selectedPage) dispatch({ type: 'move-block', pageId: selectedPage.id, blockId, direction });
    },
    onRemoveBlock: (blockId: string) => {
      if (selectedPage) dispatch({ type: 'remove-block', pageId: selectedPage.id, blockId });
    },
    onDuplicateBlock: (blockId: string) => {
      if (selectedPage) dispatch({ type: 'duplicate-block', pageId: selectedPage.id, blockId });
    },
    onReorderBlock: (blockId: string, toIndex: number) => {
      if (selectedPage) dispatch({ type: 'reorder-block', pageId: selectedPage.id, blockId, toIndex });
    },
  };

  const handleOpenDrawer = (drawer: OfficeDrawerId | null) => {
    if (drawer === 'blueprints' && !state.selectedBlueprintId) {
      const first = Object.keys(scene.blueprints)[0];
      if (first) dispatch({ type: 'select-blueprint', id: first });
      else { handleCreateBlueprint(); return; }
    }
    setOfficeDrawer(drawer);
  };

  const ribbonActions: OfficeRibbonActions = {
    project, page: selectedPage, selectedBlock: selectedPage && state.selectedBlockId ? selectedPage.blocks.find((b) => b.id === state.selectedBlockId) || null : null,
    selectedEntityId: state.selectedEntityId,
    canUndo: state.history.past.length > 0, canRedo: state.history.future.length > 0,
    playing: state.playing, canExportPdf: Boolean(desktopBridge?.renderPdf), theme,
    onUndo: () => dispatch({ type: 'undo' }), onRedo: () => dispatch({ type: 'redo' }),
    onNewProject: (engine) => dispatch({ type: 'new-project', engine }),
    onCreateFromTemplate: (templateId, framework, engine) => dispatch({ type: 'create-from-template', templateId, framework, engine }),
    onModeChange: (nextMode) => dispatch({ type: 'set-mode', mode: nextMode }),
    onFrameworkChange: (framework) => dispatch({ type: 'set-framework', framework }),
    onLoad: handleLoad, onSave: handleSave, onToggleTheme: toggleTheme,
    onAddBlock: pageActions.onAddBlock,
    onUpdateBlock: pageActions.onUpdateBlock,
    onRemoveBlock: pageActions.onRemoveBlock,
    onDuplicateBlock: pageActions.onDuplicateBlock,
    onApplyLayout: pageActions.onApplyLayout,
    onSetVariable: pageActions.onSetVariable,
    onUpdatePage: pageActions.onUpdatePage,
    onOutputMode: (mode) => dispatch({ type: 'set-output-mode', mode }),
    onRunMotion: handleMotionCommand,
    onCreateBlueprint: handleCreateBlueprint,
    onSelectBlueprint: (id) => dispatch({ type: 'select-blueprint', id }),
    onOpenDrawer: handleOpenDrawer,
    activeDrawer: officeDrawer,
    onSpawnPrefab: spawnPrefab,
    onDropGeo3d: (presetId, overrides) => {
      try {
        const outcome = dropGeo3dShape(scene, presetId, overrides);
        commit(outcome.scene, `投放参数图形 ${presetId}`);
        dispatch({ type: 'select-entity', id: outcome.entityId });
        openSceneWindow();
        log(`已投放「${presetId}」：${outcome.nodeCount} 个精确 AST 节点 · ${outcome.triangleCount} 三角面，独立 3D 窗口可播放动画`);
      } catch (err) { log(`投放图形失败: ${String(err)}`, 'error'); }
    },
    onGizmo: (gizmo) => dispatch({ type: 'set-gizmo', mode: gizmo }),
    onProjection: (view) => dispatch({ type: 'set-projection', view }),
    onToggleWireframe: () => dispatch({ type: 'toggle-wireframe' }),
    onFocus: () => setFocusTick((n) => n + 1),
    onOpenViewport: () => dispatch({ type: 'set-center-view', view: 'viewport' }),
    onOpenSceneWindow: openSceneWindow,
    onOpenPages: () => dispatch({ type: 'set-center-view', view: 'pages' }),
    onPlay: handlePlay,
    onStop: () => dispatch({ type: 'set-playing', playing: false }),
    onExportHtml: handleExportHtml,
    onExportPdf: () => { void handleExportPdf(); },
    onExportGgb: () => { void handleExportGgb(); },
    onExportZip: handleExport,
    onLog: log,
  };
  const systemDocs = catalogToDocsLines(buildOfficeCommandCatalog());
  const drawerLabels: Record<OfficeDrawerId, string> = {
    inspector: '对象检查器', blueprints: '蓝图编辑器', scene: '场景树与资源',
    console: '生成代码 / 控制台 / 数据表', ai: 'AI 生成（三段式提示词 + 内嵌 Vite）', code: '原始代码 ↔ Vite 编译产物', ast: '第三方 HTML / DOM · AST 可编辑内核', update: 'GitHub Release 自动更新', properties: '页面与属性',
  };

  return (
    <div className="app-shell office-shell">
      <TopBar
        project={project}
        theme={theme}
        canUndo={state.history.past.length > 0}
        canRedo={state.history.future.length > 0}
        onRename={(name) => dispatch({ type: 'rename-project', name })}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        onToggleTheme={toggleTheme}
      />
      <OfficeRibbon actions={ribbonActions} />
      <main className={`workspace office-workspace${officeDrawer === 'code' || officeDrawer === 'ast' ? ' fullstage-mode' : ''}`}>
        {officeDrawer === 'code' && (
          <section className="workbench-fullstage" data-workbench-stage="code" data-office-drawer="code">
            <CodeWorkspace
              project={project}
              onChangeSourceFiles={(files) => dispatch({ type: 'set-source-files', files })}
              onLog={log}
              onClose={() => setOfficeDrawer(null)}
            />
          </section>
        )}
        {officeDrawer === 'ast' && (
          <section className="workbench-fullstage" data-workbench-stage="ast" data-office-drawer="ast">
            <HtmlAstEditor
              project={project}
              onChangeSourceFiles={(files) => dispatch({ type: 'set-source-files', files })}
              onLoadProject={(loaded) => dispatch({ type: 'load-project', project: loaded })}
              onLog={log}
              onClose={() => setOfficeDrawer(null)}
            />
          </section>
        )}
        <aside className="office-thumbnails" data-office-thumbnails>
          {project.outputMode === 'spa' ? (
            <SpaStepExplorer
              project={project}
              selectedPageId={selectedPage?.id || null}
              onSelectPage={(id) => dispatch({ type: 'select-page', id })}
              onAddPage={() => dispatch({ type: 'add-page', kind: pageKindForMode(project.mode), afterId: selectedPage?.id ?? null })}
            />
          ) : (
          <PagesPanel
            pages={project.pages}
            project={project}
            selectedPageId={selectedPage?.id || null}
            entryPageId={project.entryPageId || null}
            mode={project.mode}
            onSelect={(id) => dispatch({ type: 'select-page', id })}
            onAdd={() => dispatch({ type: 'add-page', kind: pageKindForMode(project.mode), afterId: selectedPage?.id ?? null })}
            onDuplicate={(id) => dispatch({ type: 'duplicate-page', pageId: id })}
            onRemove={(id) => dispatch({ type: 'remove-page', pageId: id })}
            onMove={(id, direction) => dispatch({ type: 'move-page', pageId: id, direction })}
            onReorder={(id, toIndex) => dispatch({ type: 'reorder-page', pageId: id, toIndex })}
          />
          )}
        </aside>
        <div className="center-column">
          {showViewport ? (
            <ViewportPanel
              engine={scene.engine}
              scene={scene}
              selectedEntityId={state.selectedEntityId}
              gizmoMode={state.gizmoMode}
              projection={state.projection}
              wireframe={state.wireframe}
              playing={state.playing}
              previewHtml={state.previewHtml}
              focusRequest={focusTick}
              onSelect={(id) => dispatch({ type: 'select-entity', id })}
              onTransform={(id, transform: TransformComponent) => commit(setComponent(scene, id, 'transform', transform), '变换对象', true)}
              onGizmo={(gizmo) => dispatch({ type: 'set-gizmo', mode: gizmo })}
              onProjection={(view) => dispatch({ type: 'set-projection', view })}
              onToggleWireframe={() => dispatch({ type: 'toggle-wireframe' })}
              onFocus={() => setFocusTick((n) => n + 1)}
            />
          ) : (
            <PageEditorPanel
              project={project}
              page={selectedPage}
              pageIndex={selectedPageIndex}
              selectedBlockId={selectedPage && state.selectedBlockId ? state.selectedBlockId : null}
              selectedEntityId={state.selectedEntityId}
              onSelectPage={(id) => dispatch({ type: 'select-page', id })}
              onUpdatePage={pageActions.onUpdatePage}
              onSelectBlock={(id) => pageActions.onSelectBlock(id)}
              onAddBlock={pageActions.onAddBlock}
              onUpdateBlock={pageActions.onUpdateBlock}
              onRemoveBlock={pageActions.onRemoveBlock}
              onDuplicateBlock={pageActions.onDuplicateBlock}
              onSetEntryPage={pageActions.onSetEntryPage}
            />
          )}
        </div>
        {officeDrawer && officeDrawer !== 'code' && officeDrawer !== 'ast' && (
          <aside className="office-drawer" data-office-drawer={officeDrawer}>
            <div className="office-drawer-head">
              <strong>{drawerLabels[officeDrawer]}</strong>
              <button type="button" data-close-drawer onClick={() => setOfficeDrawer(null)} title="关闭抽屉">×</button>
            </div>
            {officeDrawer === 'console' && (
              <div className="office-drawer-content">
                <BottomPanel
                  tab={state.bottomTab}
                  result={result}
                  error={generationError}
                  console={state.console}
                  dataTables={scene.dataTables}
                  projectResult={projectResult}
                  projectError={projectError}
                  projectBlocked={projectBlocked}
                  projectCompiling={projectCompiling}
                  onSetTab={(tab) => dispatch({ type: 'set-bottom-tab', tab })}
                  onExportProject={handleExport}
                  onImportDataTable={(name, values) => commit({ ...scene, dataTables: { ...scene.dataTables, [name]: values } }, '导入数据表')}
                />
              </div>
            )}
            {officeDrawer === 'inspector' && selectedEntity && (
              <InspectorPanel
                scene={scene}
                entity={selectedEntity}
                onChangeTransform={(transform) => commit(setComponent(scene, selectedEntity.id, 'transform', transform), '编辑变换', true)}
                onChangeComponent={(type: ComponentType, value: unknown) => {
                  if (type === 'geo3d' && value) {
                    try { commit(updateGeo3dShape(scene, selectedEntity.id, value as never), '编辑参数图形'); return; }
                    catch (err) { log(`参数图形表达式无效：${String(err)}`, 'error'); }
                  }
                  commit(setComponent(scene, selectedEntity.id, type, value as never), `编辑 ${type} 组件`);
                }}
                onAddComponent={(type) => commit(setComponent(scene, selectedEntity.id, type, defaultComponent(type)), `添加 ${type} 组件`)}
                onRemoveComponent={(type) => commit(setComponent(scene, selectedEntity.id, type, null), `移除 ${type} 组件`)}
                onRename={(name) => commit(renameEntity(scene, selectedEntity.id, name), '重命名对象')}
                onOpenBlueprint={(id) => { dispatch({ type: 'select-blueprint', id }); setOfficeDrawer('blueprints'); }}
              />
            )}
            {officeDrawer === 'blueprints' && (
              <BlueprintPanel
                blueprintId={state.selectedBlueprintId}
                graph={activeBlueprint || { schemaVersion: 1, engine: scene.engine, name: 'empty', nodes: [], edges: [] }}
                onChange={(graph, label) => {
                  if (!state.selectedBlueprintId) return;
                  commit({ ...scene, blueprints: { ...scene.blueprints, [state.selectedBlueprintId]: graph } }, label);
                }}
                onLog={log}
              />
            )}
            {officeDrawer === 'scene' && (
              <>
                <HierarchyPanel
                  scene={scene}
                  selectedId={state.selectedEntityId}
                  onSelect={(id) => dispatch({ type: 'select-entity', id })}
                  onAdd={(name, parentId) => {
                    const { scene: next, id } = addEntity(scene, { name, parentId, components: ['mesh', 'material'] });
                    commit(next, `创建 ${name}`);
                    dispatch({ type: 'select-entity', id });
                  }}
                  onDelete={(id) => { commit(removeEntity(scene, id), '删除对象'); dispatch({ type: 'select-entity', id: null }); }}
                  onRename={(name) => commit(renameEntity(scene, selectedEntity!.id, name), '重命名对象')}
                  onToggleVisible={(id) => commit(toggleVisibility(scene, id), '切换显隐')}
                  onReparent={(id, parentId) => commit(reparentEntity(scene, id, parentId), '调整层级')}
                />
                <AssetsPanel scene={scene} onSpawn={spawnPrefab} onSelectBlueprint={(id) => { dispatch({ type: 'select-blueprint', id }); setOfficeDrawer('blueprints'); }} onCreateBlueprint={handleCreateBlueprint} />
              </>
            )}
            {officeDrawer === 'ai' && (
              <AiGenerationPanel
                defaultSystemDocs={systemDocs}
                framework={project.framework}
                onLog={log}
                onInsertSummary={(text) => pageActions.onAddBlock('paragraph', { text })}
              />
            )}
            {officeDrawer === 'update' && <UpdatePanel onLog={log} />}
            {officeDrawer === 'properties' && (
              <PageInspector
                page={selectedPage}
                pageIndex={selectedPageIndex}
                pageCount={project.pages.length}
                mode={project.mode}
                selectedBlockId={selectedPage && state.selectedBlockId ? state.selectedBlockId : null}
                onUpdatePage={pageActions.onUpdatePage}
                onUpdateLevel={pageActions.onUpdateLevel}
                onApplyLayout={pageActions.onApplyLayout}
                onSelectBlock={pageActions.onSelectBlock}
                onAddBlock={pageActions.onAddBlock}
                onMoveBlock={pageActions.onMoveBlock}
                onRemoveBlock={pageActions.onRemoveBlock}
                onDuplicateBlock={pageActions.onDuplicateBlock}
                onReorderBlock={pageActions.onReorderBlock}
                onDuplicatePage={() => { if (selectedPage) dispatch({ type: 'duplicate-page', pageId: selectedPage.id }); }}
                onRemovePage={() => { if (selectedPage) dispatch({ type: 'remove-page', pageId: selectedPage.id }); }}
                onOpenEditor={() => dispatch({ type: 'set-center-view', view: 'pages' })}
              />
            )}
          </aside>
        )}
      </main>
      {sceneWindowOpen && (
        <div className="scene-window-overlay" data-scene-window-overlay>
          <SceneEditorWindow
            initialScene={scene}
            onCommit={(next) => { commit(next, '独立窗口编辑 3D 场景'); setSceneWindowOpen(false); }}
            onClose={() => setSceneWindowOpen(false)}
          />
        </div>
      )}
      <footer className="office-status-bar">
        <span>{project.outputMode === 'spa' ? `SPA · ${project.pages.length} 步骤` : `多 HTML · ${project.pages.length} 文件`} · {scene.engine === 'threejs' ? 'Three.js' : 'Babylon.js'} · {project.framework.toUpperCase()}</span>
        <span>{state.console[state.console.length - 1]?.text || '就绪'}</span>
        <span>PPT 16:9 幻灯片画布 · Office 选项卡</span>
      </footer>
    </div>
  );
}
