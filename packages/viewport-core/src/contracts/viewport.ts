import type { GizmoMode, SceneDocument, TransformComponent, ViewportEngine, ViewportProjection } from '@web3d/scene-model';

export interface ViewportOptions {
  canvas: HTMLCanvasElement;
  scene: SceneDocument;
  onSelect?: (entityId: string | null) => void;
  onTransform?: (entityId: string, transform: TransformComponent) => void;
}

export interface ViewportBackend {
  readonly engine: ViewportEngine;
  syncScene(scene: SceneDocument): void;
  setSelection(entityId: string | null): void;
  setGizmoMode(mode: GizmoMode): void;
  setProjection(view: ViewportProjection): void;
  setWireframe(enabled: boolean): void;
  focusEntity(entityId: string): void;
  resize(): void;
  dispose(): void;
}
