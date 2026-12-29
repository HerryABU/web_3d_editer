import { useEffect, useRef, useState } from 'react';
import {
  addEntity, defaultComponent, removeEntity, renameEntity, reparentEntity, setComponent, toggleVisibility,
  type ComponentType, type Entity, type GizmoMode, type SceneDocument, type TransformComponent, type ViewportProjection,
} from '@web3d/scene-model';
import type { DesktopBridgeLike } from './desktop-bridge.ts';
import { HierarchyPanel } from '../layout/HierarchyPanel.tsx';
import { InspectorPanel } from '../layout/inspector/InspectorPanel.tsx';
import { ViewportPanel } from '../layout/ViewportPanel.tsx';
import { Geo3dDropBar } from '../layout/scene/Geo3dDropBar.tsx';
import { applyGeo3dAnimation, dropGeo3dShape, updateGeo3dShape } from './geo3d-drop.ts';

export interface SceneEditorWindowProps {
  bridge?: DesktopBridgeLike;
  /** 桌面原生独立窗口为 true；浏览器内以全屏抽屉方式呈现 */
  standalone?: boolean;
  initialScene?: SceneDocument;
  onCommit: (scene: SceneDocument) => void;
  onClose: () => void;
}

export function isSceneEditorWindow(): boolean {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('scene-editor') === '1';
}

/** 独立 3D 场景编辑窗口：场景树 + 实时视口 + 检查器，关闭时提示保存。 */
export function SceneEditorWindow(props: SceneEditorWindowProps) {
  const { bridge, standalone = false } = props;
  const [scene, setScene] = useState<SceneDocument | null>(props.initialScene || null);
  const [title, setTitle] = useState('3D 场景编辑');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [gizmo, setGizmo] = useState<GizmoMode>('translate');
  const [projection, setProjection] = useState<ViewportProjection>('perspective');
  const [wireframe, setWireframe] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [geoPlaying, setGeoPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const sceneRef = useRef<SceneDocument | null>(scene);
  sceneRef.current = scene;

  useEffect(() => {
    if (!geoPlaying) return;
    const timer = window.setInterval(() => {
      setElapsed((prev) => {
        const next = prev + 0.033;
        setScene((current) => current ? applyGeo3dAnimation(current, next) : current);
        setDirty(true);
        return next;
      });
    }, 33);
    return () => window.clearInterval(timer);
  }, [geoPlaying]);

  useEffect(() => {
    if (!bridge?.onSceneEditorInit) return;
    return bridge.onSceneEditorInit((incoming, incomingTitle) => {
      if (incoming && typeof incoming === 'object') {
        setScene(incoming as SceneDocument);
        setDirty(false);
        if (incomingTitle) setTitle(incomingTitle);
      }
    });
  }, [bridge]);

  useEffect(() => {
    if (!bridge?.onSceneEditorSaveRequest) return;
    return bridge.onSceneEditorSaveRequest(() => {
      if (sceneRef.current) bridge.commitSceneEditor?.(sceneRef.current);
      setDirty(false);
    });
  }, [bridge]);

  useEffect(() => {
    bridge?.setSceneEditorDirty?.(dirty);
  }, [bridge, dirty]);

  const changeScene = (next: SceneDocument) => { setScene(next); setDirty(true); };
  const selectedEntity: Entity | null = scene && selectedId ? scene.entities[selectedId] || null : null;

  const requestClose = () => {
    if (standalone) {
      window.close();
      return;
    }
    if (dirty) {
      const result = window.confirm('3D 场景有未保存的修改，是否保存后关闭窗口？');
      if (result && sceneRef.current) props.onCommit(sceneRef.current);
    }
    props.onClose();
  };

  if (!scene) {
    return <div className="scene-window-root"><div className="inspector-empty">正在加载独立 3D 场景…</div></div>;
  }

  return (
    <div className="scene-window-root" data-scene-editor-window>
      <header className="scene-window-head">
        <strong>{title}</strong>
        <span className="scene-window-hint">独立窗口 · 修改后关闭可选择保存回主编辑器</span>
        <div className="scene-window-actions">
          {(['translate', 'rotate', 'scale'] as GizmoMode[]).map((mode) => (
            <button key={mode} type="button" className={gizmo === mode ? 'active' : ''} onClick={() => setGizmo(mode)}>
              {mode === 'translate' ? '移动' : mode === 'rotate' ? '旋转' : '缩放'}
            </button>
          ))}
          <select
            aria-label="视口投影"
            value={projection}
            onChange={(e) => setProjection(e.target.value as ViewportProjection)}
          >
            <option value="perspective">透视</option>
            <option value="top">顶视</option>
            <option value="front">前视</option>
            <option value="right">右视</option>
          </select>
          <button type="button" className={wireframe ? 'active' : ''} onClick={() => setWireframe((v) => !v)}>线框</button>
          <button type="button" onClick={() => setFocusTick((n) => n + 1)}>聚焦</button>
          <button type="button" onClick={() => setPlaying((v) => !v)}>{playing ? '停止' : '播放'}</button>
          <button type="button" disabled={!dirty} onClick={() => { props.onCommit(scene); setDirty(false); }}>保存</button>
          <button type="button" data-scene-window-close onClick={requestClose}>关闭</button>
        </div>
      </header>
      <Geo3dDropBar
        scene={scene}
        playing={geoPlaying}
        elapsed={elapsed}
        onDrop={(presetId, overrides) => {
          const result = dropGeo3dShape(scene, presetId, overrides);
          changeScene(result.scene);
          setSelectedId(result.entityId);
        }}
        onTogglePlay={() => setGeoPlaying((v) => !v)}
        onSeek={(value) => {
          setElapsed(value);
          setScene((current) => current ? applyGeo3dAnimation(current, value) : current);
          setDirty(true);
        }}
      />
      <div className="scene-window-body">
        <aside className="scene-window-left">
          <HierarchyPanel
            scene={scene}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onAdd={(name, parentId) => {
              const next = addEntity(scene, { name, parentId, components: ['mesh', 'material'] });
              changeScene(next.scene);
              setSelectedId(next.id);
            }}
            onDelete={(id) => { changeScene(removeEntity(scene, id)); setSelectedId(null); }}
            onRename={(name) => selectedId && changeScene(renameEntity(scene, selectedId, name))}
            onToggleVisible={(id) => changeScene(toggleVisibility(scene, id))}
            onReparent={(id, parentId) => changeScene(reparentEntity(scene, id, parentId))}
          />
        </aside>
        <div className="scene-window-center">
          <ViewportPanel
            engine={scene.engine}
            scene={scene}
            selectedEntityId={selectedId}
            gizmoMode={gizmo}
            projection={projection}
            wireframe={wireframe}
            playing={playing}
            previewHtml={null}
            focusRequest={focusTick}
            onSelect={setSelectedId}
            onTransform={(id, transform: TransformComponent) => changeScene(setComponent(scene, id, 'transform', transform))}
            onGizmo={setGizmo}
            onProjection={setProjection}
            onToggleWireframe={() => setWireframe((v) => !v)}
            onFocus={() => setFocusTick((n) => n + 1)}
          />
        </div>
        {selectedEntity && (
          <aside className="scene-window-right">
            <InspectorPanel
              scene={scene}
              entity={selectedEntity}
              onChangeTransform={(transform) => changeScene(setComponent(scene, selectedEntity.id, 'transform', transform))}
              onChangeComponent={(type: ComponentType, value: unknown) => {
                if (type === 'geo3d' && value) {
                  try { changeScene(updateGeo3dShape(scene, selectedEntity.id, value as never)); return; }
                  catch { /* 表达式编辑中暂不合法，保留上次有效几何 */ }
                }
                changeScene(setComponent(scene, selectedEntity.id, type, value as never));
              }}
              onAddComponent={(type) => changeScene(setComponent(scene, selectedEntity.id, type, defaultComponent(type)))}
              onRemoveComponent={(type) => changeScene(setComponent(scene, selectedEntity.id, type, null))}
              onRename={(name) => changeScene(renameEntity(scene, selectedEntity.id, name))}
              onOpenBlueprint={() => { /* 独立窗口专注场景编辑，蓝图在主窗口打开 */ }}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
