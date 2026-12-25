import { useEffect, useRef } from 'react';
import type {
  GizmoMode, SceneDocument, TransformComponent, ViewportEngine, ViewportProjection,
} from '@web3d/scene-model';
import type { ViewportBackend } from '@web3d/viewport-core';
import { t } from '../app/localization.ts';

export interface ViewportPanelProps {
  engine: ViewportEngine;
  scene: SceneDocument;
  selectedEntityId: string | null;
  gizmoMode: GizmoMode;
  projection: ViewportProjection;
  wireframe: boolean;
  playing: boolean;
  previewHtml: string | null;
  focusRequest: number;
  onSelect: (id: string | null) => void;
  onTransform: (id: string, transform: TransformComponent) => void;
  onGizmo: (mode: GizmoMode) => void;
  onProjection: (view: ViewportProjection) => void;
  onToggleWireframe: () => void;
  onFocus: () => void;
}

export function ViewportPanel(props: ViewportPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backendRef = useRef<ViewportBackend | null>(null);
  const callbacksRef = useRef({ onSelect: props.onSelect, onTransform: props.onTransform });
  callbacksRef.current = { onSelect: props.onSelect, onTransform: props.onTransform };
  const initialRef = useRef({
    gizmo: props.gizmoMode, projection: props.projection, wireframe: props.wireframe,
  });

  useEffect(() => {
    let cancelled = false;
    let backend: ViewportBackend | null = null;
    const mount = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const options = {
        canvas,
        scene: props.scene,
        onSelect: (id: string | null) => callbacksRef.current.onSelect(id),
        onTransform: (id: string, transform: TransformComponent) => callbacksRef.current.onTransform(id, transform),
      };
      if (props.engine === 'threejs') {
        const mod = await import('@web3d/viewport-three');
        if (cancelled) return;
        backend = new mod.ThreeViewport(options);
      } else {
        const mod = await import('@web3d/viewport-babylon');
        if (cancelled) return;
        backend = new mod.BabylonViewport(options);
      }
      backendRef.current = backend;
      backend.setGizmoMode(initialRef.current.gizmo);
      backend.setProjection(initialRef.current.projection);
      backend.setWireframe(initialRef.current.wireframe);
      backend.setSelection(props.selectedEntityId);
    };
    mount();
    const observer = new ResizeObserver(() => backendRef.current?.resize());
    if (canvasRef.current?.parentElement) observer.observe(canvasRef.current.parentElement);
    return () => {
      cancelled = true;
      observer.disconnect();
      backend?.dispose();
      backendRef.current = null;
    };
    // Engine switch recreates the viewport backend; scene updates are synced below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.engine]);

  useEffect(() => { backendRef.current?.syncScene(props.scene); }, [props.scene]);
  useEffect(() => { backendRef.current?.setSelection(props.selectedEntityId); }, [props.selectedEntityId]);
  useEffect(() => { backendRef.current?.setGizmoMode(props.gizmoMode); }, [props.gizmoMode]);
  useEffect(() => { backendRef.current?.setProjection(props.projection); }, [props.projection]);
  useEffect(() => { backendRef.current?.setWireframe(props.wireframe); }, [props.wireframe]);
  useEffect(() => {
    if (props.focusRequest > 0 && props.selectedEntityId) backendRef.current?.focusEntity(props.selectedEntityId);
  }, [props.focusRequest]);

  return (
    <section className="viewport-panel">
      <div className="viewport-toolbar">
        <span className="viewport-badge">{t('ui.viewport')} · {props.engine === 'threejs' ? 'Three.js' : 'Babylon.js'}</span>
        {(['translate', 'rotate', 'scale'] as const).map((mode, index) => (
          <button
            key={mode}
            className={props.gizmoMode === mode ? 'active' : ''}
            onClick={() => props.onGizmo(mode)}
            title={`${mode} (Q/W/E)`}
          >
            {['W 移动', 'E 旋转', 'R 缩放'][index]}
          </button>
        ))}
        <button className={props.wireframe ? 'active' : ''} onClick={props.onToggleWireframe}>{t('ui.wireframe')}</button>
        <button onClick={props.onFocus}>{t('ui.focus')}</button>
        <span className="viewport-hint">左键选中 · 拖拽 Gizmo 变换 · 右键/Alt 拖动旋转视角 · 滚轮缩放</span>
      </div>
      <div className="viewport-stage">
        {props.playing && props.previewHtml ? (
          <iframe
            title="play-preview"
            srcDoc={props.previewHtml}
            sandbox="allow-scripts allow-same-origin"
            className="play-iframe"
          />
        ) : (
          <canvas ref={canvasRef} className="viewport-canvas" />
        )}
        {props.playing && <div className="play-badge">▶ PLAY MODE — 生成代码沙箱执行中</div>}
      </div>
    </section>
  );
}
