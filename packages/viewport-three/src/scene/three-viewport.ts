import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { GizmoMode, SceneDocument, ViewportProjection } from '@web3d/scene-model';
import type { ViewportBackend, ViewportOptions } from '@web3d/viewport-core';
import { TransformGizmo } from '../gizmo/transform-gizmo.ts';
import { applyTransform, createObject, type ObjectRecord } from './object-factory.ts';

export class ThreeViewport implements ViewportBackend {
  readonly engine = 'threejs' as const;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private orbit: OrbitControls;
  private gizmo: TransformGizmo;
  private grid: THREE.GridHelper;
  private axes: THREE.AxesHelper;
  private selectionBox: THREE.BoxHelper | null = null;
  private objects = new Map<string, ObjectRecord>();
  private selectedId: string | null = null;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private animationFrame = 0;
  private disposed = false;
  private gizmoDragging = false;

  constructor(private options: ViewportOptions) {
    const canvas = options.canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(options.scene.environment.background);
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
    this.camera.position.set(8, 7, 12);
    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.enableDamping = true;
    this.orbit.target.set(0, 1, 0);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    this.grid = new THREE.GridHelper(40, 40, 0x4b5b78, 0x263148);
    this.axes = new THREE.AxesHelper(2);
    this.scene.add(this.grid, this.axes);
    this.gizmo = new TransformGizmo(this.scene, this.camera, canvas, {
      onDragStateChange: (dragging) => { this.gizmoDragging = dragging; this.orbit.enabled = !dragging; },
      onTransform: (id, transform) => options.onTransform?.(id, transform),
    });
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.syncScene(options.scene);
    this.resize();
    this.loop();
  }

  syncScene(scene: SceneDocument): void {
    this.scene.background = new THREE.Color(scene.environment.background);
    this.grid.visible = scene.environment.grid;
    for (const [id, record] of [...this.objects]) {
      if (!scene.entities[id]) {
        this.gizmo.attach(null, null);
        record.object.removeFromParent();
        disposeObject(record.object);
        this.objects.delete(id);
      }
    }
    for (const entity of Object.values(scene.entities)) {
      const signature = JSON.stringify({ mesh: entity.components.mesh, material: entity.components.material, light: entity.components.light, geo3d: entity.components.geo3d });
      let record = this.objects.get(entity.id);
      if (!record || record.componentSignature !== signature || record.geometrySignature !== JSON.stringify(entity.components.mesh)) {
        if (record) {
          if (this.selectedId === entity.id) this.gizmo.attach(null, null);
          record.object.removeFromParent();
          disposeObject(record.object);
        }
        record = createObject(entity);
        this.objects.set(entity.id, record);
      } else {
        record.object.name = entity.name;
        applyTransform(record.object, entity);
      }
    }
    for (const entity of Object.values(scene.entities)) {
      const record = this.objects.get(entity.id);
      if (!record) continue;
      const desiredParent = entity.parentId ? this.objects.get(entity.parentId)?.object || this.scene : this.scene;
      if (record.object.parent !== desiredParent) desiredParent.add(record.object);
    }
    this.setSelection(this.selectedId);
  }

  setSelection(entityId: string | null): void {
    this.selectedId = entityId;
    const record = entityId ? this.objects.get(entityId) : null;
    this.gizmo.attach(entityId, record?.object || null);
    if (this.selectionBox) {
      this.selectionBox.removeFromParent();
      this.selectionBox.dispose();
      this.selectionBox = null;
    }
    if (record && record.object instanceof THREE.Mesh) {
      this.selectionBox = new THREE.BoxHelper(record.object, 0x2f6fd0);
      this.scene.add(this.selectionBox);
    }
  }

  setGizmoMode(mode: GizmoMode): void {
    this.gizmo.setMode(mode);
  }

  setProjection(view: ViewportProjection): void {
    const target = this.orbit.target;
    const radius = Math.max(6, this.camera.position.distanceTo(target));
    if (view === 'top') this.camera.position.set(target.x, target.y + radius, target.z + 0.001);
    else if (view === 'front') this.camera.position.set(target.x, target.y, target.z + radius);
    else if (view === 'right') this.camera.position.set(target.x + radius, target.y, target.z);
    else this.camera.position.set(target.x + radius * 0.6, target.y + radius * 0.5, target.z + radius * 0.8);
    this.camera.lookAt(target);
    this.orbit.update();
  }

  setWireframe(enabled: boolean): void {
    for (const { object } of this.objects.values()) {
      object.traverse((child) => {
        if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
          child.material.wireframe = enabled;
        }
      });
    }
  }

  focusEntity(entityId: string): void {
    const record = this.objects.get(entityId);
    if (!record) return;
    const box = new THREE.Box3().setFromObject(record.object);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length() || 4;
    this.orbit.target.copy(center);
    this.camera.position.copy(center).add(new THREE.Vector3(size * 0.8, size * 0.6, size * 1.2));
    this.orbit.update();
  }

  resize(): void {
    const { clientWidth, clientHeight } = this.options.canvas.parentElement || this.options.canvas;
    const width = Math.max(1, clientWidth);
    const height = Math.max(1, clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrame);
    this.options.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.gizmo.dispose();
    this.orbit.dispose();
    this.renderer.dispose();
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.animationFrame = requestAnimationFrame(this.loop);
    this.orbit.update();
    this.selectionBox?.update();
    this.renderer.render(this.scene, this.camera);
  };

  private handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.gizmoDragging) return;
    const rect = this.options.canvas.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects([...this.objects.values()].map((r) => r.object), true);
    if (!hits.length) {
      this.options.onSelect?.(null);
      return;
    }
    let node: THREE.Object3D | null = hits[0].object;
    while (node && !node.userData.entityId) node = node.parent;
    this.options.onSelect?.(node?.userData.entityId || null);
  };

}

function disposeObject(object: THREE.Object3D): void {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) material.dispose();
    }
  });
}
