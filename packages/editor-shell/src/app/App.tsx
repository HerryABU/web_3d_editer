import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { checkBrowserExportLicenses } from '@web3d/export-runtime';
import { buildPreviewHtml, compileGeneratedCode } from '@web3d/preview-runtime';
import { createSceneExportManifest } from '@web3d/scene-codegen';
import {
  addEntity, defaultComponent, removeEntity, renameEntity, reparentEntity, setComponent,
  toggleVisibility,
  type ComponentType, type Entity, type SceneDocument, type TransformComponent, type ViewportEngine,
} from '@web3d/scene-model';
import licenses from '../../../../licenses.json';
import { BottomPanel } from '../layout/BottomPanel.tsx';
import { BlueprintPanel } from '../layout/BlueprintPanel.tsx';
import { HierarchyPanel } from '../layout/HierarchyPanel.tsx';
import { AssetsPanel, type PrefabSpec } from '../layout/AssetsPanel.tsx';
import { InspectorPanel } from '../layout/inspector/InspectorPanel.tsx';
import { TopBar } from '../layout/TopBar.tsx';
import { ViewportPanel } from '../layout/ViewportPanel.tsx';
import { createWorkspaceState, workspaceReducer } from './workspace-state.ts';
import { useSceneCodegen } from './use-scene-codegen.ts';

function downloadFile(name: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function App() {
  const [state, dispatch] = useReducer(workspaceReducer, undefined, () => createWorkspaceState('threejs'));
  const [focusTick, setFocusTick] = useState(0);
  const scene = state.history.present;
  const { result, error: generationError } = useSceneCodegen(scene);
  const resultRef = useRef(result);
  resultRef.current = result;
  const log = useCallback((text: string, level: 'info' | 'error' = 'info') => dispatch({ type: 'log', entry: { level, text } }), []);

  const commit = useCallback((next: SceneDocument, label: string, coalesce = false) => {
    dispatch({ type: 'commit-scene', scene: next, label, coalesce });
  }, []);

  const selectedEntity = state.selectedEntityId ? scene.entities[state.selectedEntityId] || null : null;
  const activeBlueprint = state.selectedBlueprintId ? scene.blueprints[state.selectedBlueprintId] || null : null;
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

  useEffect(() => {
    if (!state.playing || !resultRef.current) return;
    let cancelled = false;
    compileGeneratedCode(resultRef.current.code)
      .then((compiled) => {
        if (cancelled) return;
        const doc = buildPreviewHtml(scene.engine, compiled.js);
        dispatch({ type: 'set-preview', html: doc.html, lineOffset: doc.lineOffset });
        log(`Play 模式已编译并运行（${compiled.lineCount} 行 TS）`);
      })
      .catch((err) => log(`Play 编译失败: ${String(err)}`, 'error'));
    return () => { cancelled = true; };
  }, [state.playing, scene]);

  const handlePlay = () => {
    if (!result) { log('场景代码尚未生成，无法运行', 'error'); return; }
    dispatch({ type: 'set-playing', playing: true });
  };

  const handleExport = () => {
    try {
      const manifest = createSceneExportManifest(scene, licenses);
      const licenseResult = checkBrowserExportLicenses(manifest.dependencies, licenses);
      if (!licenseResult.ok) {
        log(`EXPORT BLOCKED: ${licenseResult.violations.join('; ')}`, 'error');
        return;
      }
      if (!result) throw new Error(generationError || '场景代码未生成');
      downloadFile('main.ts', result.code);
      downloadFile('package.json', manifest.packageJson);
      downloadFile('licenses.json', manifest.licensesJson);
      log('已导出 main.ts、package.json、licenses.json');
    } catch (err) { log(`导出失败: ${String(err)}`, 'error'); }
  };

  const handleSave = () => downloadFile(`${scene.name || 'scene'}.scene.json`, JSON.stringify(scene, null, 2));
  const handleLoad = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async () => {
      try {
        const loaded = JSON.parse(await input.files![0].text()) as SceneDocument;
        dispatch({ type: 'load-scene', scene: loaded });
      } catch (err) { log(`加载失败: ${String(err)}`, 'error'); }
    };
    input.click();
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

  return (
    <div className="app-shell">
      <TopBar
        scene={scene}
        canUndo={state.history.past.length > 0}
        canRedo={state.history.future.length > 0}
        playing={state.playing}
        wireframe={state.wireframe}
        gizmoMode={state.gizmoMode}
        projection={state.projection}
        versions={versions}
        onRename={(name) => commit({ ...scene, name }, '重命名场景')}
        onNewProject={(engine: ViewportEngine) => dispatch({ type: 'new-scene', engine })}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        onGizmo={(mode) => dispatch({ type: 'set-gizmo', mode })}
        onProjection={(view) => dispatch({ type: 'set-projection', view })}
        onToggleWireframe={() => dispatch({ type: 'toggle-wireframe' })}
        onPlay={handlePlay}
        onStop={() => dispatch({ type: 'set-playing', playing: false })}
        onSave={handleSave}
        onLoad={handleLoad}
        onExport={handleExport}
      />
      <main className="workspace">
        <aside className="left-dock">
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
            onRename={(id, name) => commit(renameEntity(scene, id, name), '重命名对象')}
            onToggleVisible={(id) => commit(toggleVisibility(scene, id), '切换显隐')}
            onReparent={(id, parentId) => commit(reparentEntity(scene, id, parentId), '调整层级')}
          />
          <AssetsPanel
            scene={scene}
            onSpawn={spawnPrefab}
            onSelectBlueprint={(id) => dispatch({ type: 'select-blueprint', id })}
            onCreateBlueprint={() => {
              const id = `bp_${Date.now().toString(36)}`;
              const blueprint = {
                schemaVersion: 1 as const, engine: scene.engine, name: `blueprint-${Object.keys(scene.blueprints).length + 1}`,
                nodes: [{ id: 'b_self', type: 'behavior-self', position: { x: 40, y: 80 }, config: {} }],
                edges: [],
              };
              commit({ ...scene, blueprints: { ...scene.blueprints, [id]: blueprint } }, '新建蓝图');
              dispatch({ type: 'select-blueprint', id });
            }}
          />
        </aside>
        <div className="center-column">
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
            onGizmo={(mode) => dispatch({ type: 'set-gizmo', mode })}
            onProjection={(view) => dispatch({ type: 'set-projection', view })}
            onToggleWireframe={() => dispatch({ type: 'toggle-wireframe' })}
            onFocus={() => setFocusTick((n) => n + 1)}
          />
          <BottomPanel
            tab={state.bottomTab}
            result={result}
            error={generationError}
            console={state.console}
            dataTables={scene.dataTables}
            onSetTab={(tab) => dispatch({ type: 'set-bottom-tab', tab })}
            onImportDataTable={(name, values) => commit({ ...scene, dataTables: { ...scene.dataTables, [name]: values } }, '导入数据表')}
          />
        </div>
        <aside className="right-dock">
          <div className="right-tabs">
            <button className={state.rightTab === 'inspector' ? 'active' : ''} onClick={() => dispatch({ type: 'set-right-tab', tab: 'inspector' })}>检视器</button>
            <button className={state.rightTab === 'blueprint' ? 'active' : ''} onClick={() => dispatch({ type: 'set-right-tab', tab: 'blueprint' })}>行为蓝图</button>
          </div>
          {state.rightTab === 'inspector' ? (
            <InspectorPanel
              scene={scene}
              entity={selectedEntity}
              onChangeTransform={(transform) => commit(setComponent(scene, selectedEntity!.id, 'transform', transform), '编辑变换', true)}
              onChangeComponent={(type: ComponentType, value: unknown) => commit(setComponent(scene, selectedEntity!.id, type, value as never), `编辑 ${type} 组件`)}
              onAddComponent={(type) => commit(setComponent(scene, selectedEntity!.id, type, defaultComponent(type)), `添加 ${type} 组件`)}
              onRemoveComponent={(type) => commit(setComponent(scene, selectedEntity!.id, type, null), `移除 ${type} 组件`)}
              onRename={(name) => commit(renameEntity(scene, selectedEntity!.id, name), '重命名对象')}
              onOpenBlueprint={(id) => dispatch({ type: 'select-blueprint', id })}
            />
          ) : (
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
        </aside>
      </main>
    </div>
  );
}
