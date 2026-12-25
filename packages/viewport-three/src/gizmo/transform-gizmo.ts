import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { GizmoMode } from '@web3d/scene-model';
import { readTransform } from '../scene/object-factory.ts';

export interface GizmoCallbacks {
  onDragStateChange: (dragging: boolean) => void;
  onTransform: (entityId: string, transform: ReturnType<typeof readTransform>) => void;
}

export class TransformGizmo {
  private controls: TransformControls;
  private attachedId: string | null = null;

  constructor(
    scene: THREE.Scene,
    camera: THREE.Camera,
    domElement: HTMLElement,
    private callbacks: GizmoCallbacks,
  ) {
    this.controls = new TransformControls(camera, domElement);
    this.controls.setSize(0.85);
    scene.add(this.controls.getHelper());
    this.controls.addEventListener('dragging-changed', (event) => {
      callbacks.onDragStateChange(Boolean(event.value));
    });
    this.controls.addEventListener('objectChange', () => {
      const object = this.controls.object;
      if (object && this.attachedId) callbacks.onTransform(this.attachedId, readTransform(object));
    });
  }

  attach(entityId: string | null, object: THREE.Object3D | null): void {
    this.attachedId = entityId;
    if (object) this.controls.attach(object);
    else this.controls.detach();
  }

  setMode(mode: GizmoMode): void {
    this.controls.setMode(mode);
  }

  setVisible(visible: boolean): void {
    this.controls.getHelper().visible = visible;
    this.controls.enabled = visible;
  }

  dispose(): void {
    this.controls.dispose();
  }
}
