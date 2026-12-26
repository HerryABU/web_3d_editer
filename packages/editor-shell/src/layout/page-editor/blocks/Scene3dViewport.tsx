import { useEffect, useRef, useState } from 'react';
import type { SceneDocument, ViewportEngine } from '@web3d/scene-model';
import type { ViewportBackend } from '@web3d/viewport-core';

export interface Scene3dViewportProps {
  engine: ViewportEngine;
  scene: SceneDocument;
  height: number;
  focusEntityId?: string;
  ariaLabel?: string;
}

/**
 * 页面内的轻量 3D 舞台：复用 Three / Babylon 视口后端，把场景实时嵌进页面块里。
 * 关闭选中与拖拽回调，仅保留旋转视角与滚轮缩放，适合作为 PPT 里的 3D 演示块。
 */
export function Scene3dViewport(props: Scene3dViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const backendRef = useRef<ViewportBackend | null>(null);
  const latestProps = useRef(props);
  latestProps.current = props;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let backend: ViewportBackend | null = null;
    setFailed(false);
    const mount = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        const options = { canvas, scene: latestProps.current.scene };
        if (latestProps.current.engine === 'threejs') {
          const mod = await import('@web3d/viewport-three');
          if (cancelled) return;
          backend = new mod.ThreeViewport(options);
        } else {
          const mod = await import('@web3d/viewport-babylon');
          if (cancelled) return;
          backend = new mod.BabylonViewport(options);
        }
        backendRef.current = backend;
        backend.setSelection(null);
        backend.setProjection('perspective');
        const focusId = latestProps.current.focusEntityId;
        if (focusId) backend.focusEntity(focusId);
        backend.resize();
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    void mount();
    const observer = new ResizeObserver(() => backendRef.current?.resize());
    if (stageRef.current) observer.observe(stageRef.current);
    return () => {
      cancelled = true;
      observer.disconnect();
      backend?.dispose();
      backendRef.current = null;
    };
  }, [props.engine]);

  useEffect(() => {
    backendRef.current?.syncScene(props.scene);
  }, [props.scene]);

  useEffect(() => {
    if (props.focusEntityId) backendRef.current?.focusEntity(props.focusEntityId);
  }, [props.focusEntityId]);

  return (
    <div className="pe-scene-stage" ref={stageRef} style={{ height: props.height }} data-scene-stage>
      <canvas ref={canvasRef} className="pe-scene-canvas" aria-label={props.ariaLabel || '3D 演示舞台'} />
      {failed && <div className="pe-scene-fallback">当前环境无法初始化 WebGL，导出后的项目仍会渲染 3D 演示块。</div>}
    </div>
  );
}
