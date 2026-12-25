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
  private visible = true;

  constructor(scene: BABYLON.Scene, private callbacks: BabylonGizmoCallbacks) {
    this.manager = new BABYLON.GizmoManager(scene);
    this.manager.usePointerToAttachGizmos = false;
    this.manager.gizmos.positionGizmo?.onDragObservable.add(() => this.notify());
    this.manager.gizmos.rotationGizmo?.onDragObservable.add(() => this.notify());
    this.manager.gizmos.scaleGizmo?.onDragObservable.add(() => this.notify());
    this.applyFlags();
  }

  attach(entityId: string | null, node: BABYLON.AbstractMesh | null): void {
    this.attachedId = entityId;
    this.manager.attachToMesh(node);
  }

  setMode(mode: GizmoMode): void {
    this.mode = mode;
    this.applyFlags();
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.applyFlags();
  }

  dispose(): void {
    this.manager.dispose();
  }

  private applyFlags(): void {
    this.manager.positionGizmoEnabled = this.visible && this.mode === 'translate';
    this.manager.rotationGizmoEnabled = this.visible && this.mode === 'rotate';
    this.manager.scaleGizmoEnabled = this.visible && this.mode === 'scale';
  }

  private notify(): void {
    const node = this.manager.attachedMesh;
    if (node && this.attachedId) this.callbacks.onTransform(this.attachedId, readTransform(node));
  }
}
