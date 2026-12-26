import {
  addEntity, defaultComponent, setComponent,
  type Entity, type SceneDocument, type ViewportEngine,
} from '@web3d/scene-model';
import { elementAuxiliary, elementColor, elementPoint3d, elementShown } from '../geogebra/accessors.ts';
import { commandsOf, elementsOf, type GgbCommand, type GgbDocument, type GgbElement } from '../geogebra/model.ts';
import { rgbToHex } from '../geometry/color.ts';
import { ggbToEditor } from '../geometry/coordinates.ts';
import { resolveImportedSphere } from './sphere-resolver.ts';

export interface ImportedSceneSummary {
  scene: SceneDocument;
  spheres: number;
  points: number;
  /** 未映射进场景的元素标签与原因（供页面摘要展示） */
  skipped: string[];
}

const DEFAULT_SPHERE_COLOR = '#7aa2f7';
const DEFAULT_POINT_COLOR = '#f78c6c';
const POINT_RADIUS = 0.08;

function entityId(label: string, used: Set<string>): string {
  const safe = label.replace(/[^A-Za-z0-9_]/g, '_') || 'obj';
  let id = `e_ggb_${safe}`;
  let index = 2;
  while (used.has(id)) {
    id = `e_ggb_${safe}_${index}`;
    index += 1;
  }
  used.add(id);
  return id;
}

function elementColorHex(element: Parameters<typeof elementColor>[0], fallback: string): string {
  const color = elementColor(element);
  return color ? rgbToHex(color) : fallback;
}

function addSphere(
  scene: SceneDocument,
  options: { id: string; name: string; center: [number, number, number]; radius: number; color: string },
): SceneDocument {
  const added = addEntity(scene, { id: options.id, name: options.name, components: ['mesh', 'material'] });
  let next = setComponent(added.scene, added.id, 'transform', {
    position: ggbToEditor(options.center),
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  });
  next = setComponent(next, added.id, 'mesh', {
    ...defaultComponent('mesh'),
    shape: 'sphere',
    radius: options.radius,
    segments: 32,
  });
  next = setComponent(next, added.id, 'material', {
    ...defaultComponent('material'),
    color: options.color,
    roughness: 0.35,
    metalness: 0.1,
  });
  return next;
}

function addCamera(scene: SceneDocument, focusRadius: number): { scene: SceneDocument; cameraId: string } {
  const added = addEntity(scene, { id: 'e_ggb_camera', name: '主相机', components: ['camera'] });
  const distance = Math.max(4, focusRadius * 2.4 + 4);
  let next = setComponent(added.scene, added.id, 'transform', {
    position: [0, distance * 0.45, distance],
    rotation: [-12, 0, 0],
    scale: [1, 1, 1],
  });
  next = setComponent(next, added.id, 'camera', {
    ...defaultComponent('camera'),
    orbitRadius: distance,
    autoRotate: false,
    active: true,
  });
  return { scene: next, cameraId: added.id };
}

function addLight(scene: SceneDocument): SceneDocument {
  const added = addEntity(scene, { id: 'e_ggb_light', name: '主光源', components: ['light'] });
  let next = setComponent(added.scene, added.id, 'transform', {
    position: [6, 10, 6],
    rotation: [-45, 30, 0],
    scale: [1, 1, 1],
  });
  next = setComponent(next, added.id, 'light', {
    ...defaultComponent('light'),
    type: 'directional',
    color: '#ffffff',
    intensity: 1.3,
  });
  return next;
}

function emptyScene(engine: ViewportEngine, name: string): SceneDocument {
  return {
    schemaVersion: 2,
    engine,
    name,
    rootIds: [],
    entities: {},
    blueprints: {},
    dataTables: {},
    environment: { gravity: [0, -9.81, 0], fixedDtSteps: 240, background: '#0f111a', grid: true },
  };
}

/**
 * 把 GeoGebra 构造中的 3D 几何映射为编辑器场景：
 * 标准球面 quadric / quadriclimited → sphere 实体，可见 point3d → 小尺寸 sphere 点。
 * 其余对象（多面体、平面、2D 对象）不强行近似，记入 skipped 供页面摘要说明。
 */
export function buildImportedScene(doc: GgbDocument, engine: ViewportEngine = 'threejs'): ImportedSceneSummary {
  let scene = emptyScene(engine, 'geogebra-import');
  const usedIds = new Set<string>(['e_ggb_camera', 'e_ggb_light']);
  const skipped: string[] = [];
  let spheres = 0;
  let points = 0;
  let maxExtent = 0;

  const elements = elementsOf(doc);
  const elementsByLabel = new Map<string, GgbElement>(elements.map((item) => [item.label, item]));
  const commandByOutput = new Map<string, GgbCommand>();
  for (const command of commandsOf(doc)) {
    for (const label of Object.values(command.output)) {
      if (label && !commandByOutput.has(label)) commandByOutput.set(label, command);
    }
  }

  for (const element of elements) {
    if (!elementShown(element) || elementAuxiliary(element)) continue;
    const label = element.label || element.type;

    if (element.type === 'quadric' || element.type === 'quadriclimited') {
      const sphere = resolveImportedSphere(element, elementsByLabel, commandByOutput);
      if (!sphere) {
        skipped.push(`${label}（${element.type} 不是标准球面）`);
        continue;
      }
      if (!(sphere.radius > 0) || !Number.isFinite(sphere.radius)) {
        skipped.push(`${label}（半径无效）`);
        continue;
      }
      scene = addSphere(scene, {
        id: entityId(label, usedIds),
        name: label,
        center: sphere.center,
        radius: sphere.radius,
        color: elementColorHex(element, DEFAULT_SPHERE_COLOR),
      });
      spheres += 1;
      maxExtent = Math.max(maxExtent, ...sphere.center.map((v) => Math.abs(v)), sphere.radius);
      continue;
    }

    if (element.type === 'point3d') {
      const point = elementPoint3d(element);
      if (!point) continue;
      scene = addSphere(scene, {
        id: entityId(label, usedIds),
        name: `点 ${label}`,
        center: point,
        radius: POINT_RADIUS,
        color: elementColorHex(element, DEFAULT_POINT_COLOR),
      });
      points += 1;
      maxExtent = Math.max(maxExtent, ...point.map((v) => Math.abs(v)));
      continue;
    }

    if (element.type === 'polyhedron' || element.type === 'net' || element.type === 'quadricpart') {
      skipped.push(`${label}（${element.type} 未逐面重建）`);
    }
  }

  const withCamera = addCamera(scene, maxExtent);
  scene = addLight(withCamera.scene);
  // 相机排在最前，保证实体列表顺序稳定（相机 → 光源 → 几何体）
  const ordered = [withCamera.cameraId, 'e_ggb_light', ...scene.rootIds.filter((id) => id !== withCamera.cameraId && id !== 'e_ggb_light')];
  const entities: Record<string, Entity> = { ...scene.entities };
  return { scene: { ...scene, rootIds: ordered, entities }, spheres, points, skipped };
}
