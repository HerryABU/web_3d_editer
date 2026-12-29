import * as BABYLON from '@babylonjs/core';
import type { GizmoMode, SceneDocument, ViewportProjection } from '@web3d/scene-model';
import type { ViewportBackend, ViewportOptions } from '@web3d/viewport-core';
import { BabylonGizmo } from '../gizmo/gizmo-manager.ts';
import { createGrid } from './grid.ts';
import { applyTransform, createObject, type ObjectRecord } from './object-factory.ts';

export class BabylonViewport implements ViewportBackend {
  readonly engine = 'babylonjs' as const;
  private engineInstance: BABYLON.Engine;
  private scene: BABYLON.Scene;
  private camera: BABYLON.ArcRotateCamera;
  private grid: BABYLON.Mesh;
  private highlight: BABYLON.HighlightLayer;
  private gizmo: BabylonGizmo;
  private objects = new Map<string, ObjectRecord>();
  private selectedId: string | null = null;
  private disposed = false;

  constructor(private options: ViewportOptions) {
    this.engineInstance = new BABYLON.Engine(options.canvas, true);
    this.scene = new BABYLON.Scene(this.engineInstance);
    this.scene.clearColor = BABYLON.Color4.FromHexString(options.scene.environment.background + 'ff');
    this.camera = new BABYLON.ArcRotateCamera('editor-camera', -Math.PI / 2, Math.PI / 3, 14, new BABYLON.Vector3(0, 1, 0), this.scene);
    this.camera.attachControl(options.canvas, true);
    const ambient = new BABYLON.HemisphericLight('editor-ambient', new BABYLON.Vector3(0, 1, 0), this.scene);
    ambient.intensity = 0.55;
    this.grid = createGrid(this.scene);
    this.highlight = new BABYLON.HighlightLayer('editor-highlight', this.scene);
    this.gizmo = new BabylonGizmo(this.scene, {
      onTransform: (id, transform) => options.onTransform?.(id, transform),
    });
    this.scene.onPointerObservable.add((info) => {
      if (info.type !== BABYLON.PointerEventTypes.POINTERPICK) return;
      const mesh = info.pickInfo?.pickedMesh;
      const entityId = findEntityId(mesh);
      options.onSelect?.(entityId);
    });
    this.syncScene(options.scene);
    this.resize();
    this.engineInstance.runRenderLoop(() => {
      if (!this.disposed) this.scene.render();
    });
  }

  syncScene(scene: SceneDocument): void {
    this.scene.clearColor = BABYLON.Color4.FromHexString(scene.environment.background + 'ff');
    this.grid.setEnabled(scene.environment.grid);
    for (const [id, record] of [...this.objects]) {
      if (!scene.entities[id]) {
        this.gizmo.attach(null, null);
        record.node.dispose();
        this.objects.delete(id);
      }
    }
    for (const entity of Object.values(scene.entities)) {
      const signature = JSON.stringify({ mesh: entity.components.mesh, material: entity.components.material, light: entity.components.light, geo3d: entity.components.geo3d });
      let record = this.objects.get(entity.id);
      if (!record || record.componentSignature !== signature) {
        if (record) {
          if (this.selectedId === entity.id) this.gizmo.attach(null, null);
          record.node.dispose();
        }
        record = createObject(entity, this.scene);
        this.objects.set(entity.id, record);
      } else {
        record.node.name = entity.name;
        record.node.metadata = { entityId: entity.id };
        applyTransform(record.node, entity);
      }
    }
    for (const entity of Object.values(scene.entities)) {
      const record = this.objects.get(entity.id);
      if (record) record.node.parent = entity.parentId ? this.objects.get(entity.parentId)?.node || null : null;
    }
    this.setSelection(this.selectedId);
  }

  setSelection(entityId: string | null): void {
    this.selectedId = entityId;
    this.highlight.removeAllMeshes();
    const record = entityId ? this.objects.get(entityId) : null;
    if (record && record.node instanceof BABYLON.Mesh) {
      this.highlight.addMesh(record.node, BABYLON.Color3.FromHexString('#2f6fd0'));
      this.gizmo.attach(entityId, record.node instanceof BABYLON.Mesh ? record.node : null);
    } else {
      this.gizmo.attach(null, null);
    }
  }

  setGizmoMode(mode: GizmoMode): void {
    this.gizmo.setMode(mode);
  }

  setProjection(view: ViewportProjection): void {
    const radius = this.camera.radius;
    if (view === 'top') { this.camera.alpha = -Math.PI / 2; this.camera.beta = 0.05; }
    else if (view === 'front') { this.camera.alpha = -Math.PI / 2; this.camera.beta = Math.PI / 2; }
    else if (view === 'right') { this.camera.alpha = 0; this.camera.beta = Math.PI / 2; }
    else { this.camera.alpha = -Math.PI / 2; this.camera.beta = Math.PI / 3; }
    this.camera.radius = radius;
  }

  setWireframe(enabled: boolean): void {
    for (const { node } of this.objects.values()) {
      if (node instanceof BABYLON.Mesh && node.material instanceof BABYLON.StandardMaterial) {
        node.material.wireframe = enabled;
      }
    }
  }

  focusEntity(entityId: string): void {
    const record = this.objects.get(entityId);
    if (!record) return;
    this.camera.setTarget(record.node instanceof BABYLON.TransformNode ? record.node.getAbsolutePosition() : BABYLON.Vector3.Zero());
    this.camera.radius = 6;
  }

  resize(): void {
    this.engineInstance.resize();
  }

  dispose(): void {
    this.disposed = true;
    this.engineInstance.stopRenderLoop();
    this.gizmo.dispose();
    this.highlight.dispose();
    this.scene.dispose();
    this.engineInstance.dispose();
  }
}

function findEntityId(node: BABYLON.Node | null | undefined): string | null {
  let current = node;
  while (current) {
    const metadata = current.metadata as { entityId?: string } | undefined;
    if (metadata?.entityId) return metadata.entityId;
    current = current.parent;
  }
  return null;
}
