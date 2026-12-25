import * as BABYLON from '@babylonjs/core';
import type { GizmoMode } from '@web3d/scene-model';
import { readTransform } from '../scene/object-factory.ts';

export interface BabylonGizmoCallbacks {
  onTransform: (entityId: string, transform: ReturnType<typeof readTransform>) => void;
}

export class BabylonGizmo {
  private manager: BABYLON.GizmoManager;
  private attachedId: string | null = null;
  private mode: GizmoMode = 'translate';

  constructor(scene: BABYLON.Scene, private callbacks: BabylonGizmoCallbacks) {
    this.manager = new BABYLON.GizmoManager(scene);
    this.manager.usePointerToAttachGizmos = false;
    this.manager.setMode('translate');
    this.manager.gizmos.positionGizmo?.onDragObservable.add(() => this.notify());
    this.manager.gizmos.rotationGizmo?.onDragObservable.add(() => this.notify());
    this.manager.gizmos.scaleGizmo?.onDragObservable.add(() => this.notify());
  }

  attach(entityId: string | null, node: BABYLON.TransformNode | null): void {
    this.attachedId = entityId;
    this.manager.attachToMesh(node instanceof BABYLON.Mesh ? node : null);
  }

  setMode(mode: GizmoMode): void {
    this.mode = mode;
    this.manager.setMode(mode);
  }

  setVisible(visible: boolean): void {
    this.manager.positionGizmoEnabled = visible && this.mode === 'translate';
    this.manager.rotationGizmoEnabled = visible && this.mode === 'rotate';
    this.manager.scaleGizmoEnabled = visible && this.mode === 'scale';
  }

  dispose(): void {
    this.manager.dispose();
  }

  private notify(): void {
    const node = this.manager.attachedMesh;
    if (node && this.attachedId) this.callbacks.onTransform(this.attachedId, readTransform(node));
  }
}
