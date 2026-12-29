import { blockSummary, isWidgetBlock, type ProjectDocument, type TextBlock } from '@web3d/project-model';
import type { Entity, SceneDocument } from '@web3d/scene-model';
import { colorNode, coordsNode, doubleValueNode, elementNode, formatNumber, layerNode, labelModeNode, showNode } from '../geogebra/nodes.ts';
import type { GgbDocument, GgbItem } from '../geogebra/model.ts';
import { hexToRgb, type RgbColor } from '../geometry/color.ts';
import { editorToGgb } from '../geometry/coordinates.ts';
import { createLabelAllocator, isValidGgbLabel, type LabelAllocator } from '../geometry/labels.ts';
import { QUADRIC_ATTRS, sphereQuadric } from '../geometry/quadric.ts';
import { xmlNode, type XmlNode } from '../xml/xml-node.ts';
import { attachProjectScripts, reservedScriptLabels } from '../scripts/attach-scripts.ts';

export interface GgbExportStats {
  variables: number;
  spheres: number;
  points: number;
  boxes: number;
  texts: number;
  scripts: number;
  skippedEntities: number;
}

export interface BuiltGgbExport {
  doc: GgbDocument;
  stats: GgbExportStats;
  warnings: string[];
  /** 写入 ZIP 的 geogebra_javascript.js 文本 */
  globalJavaScript: string;
}

const DEFAULT_MATERIAL: RgbColor = { r: 122, g: 162, b: 247 };
const POINT_RADIUS_LIMIT = 0.1;
const RESERVED_LABELS = ['x', 'y', 'z', 'e', 'i', 'π'];

/** 文本块转 GeoGebra 字符串表达式：双引号包裹，转义反斜杠 / 引号 / 换行 / 制表符。 */
export function encodeGgbTextExpression(text: string): string {
  const escaped = text
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

function materialColor(entity: Entity): RgbColor {
  const color = entity.components.material?.color;
  return (color && hexToRgb(color)) || DEFAULT_MATERIAL;
}

function textElementNode(label: string, position: { x: number; y: number }): XmlNode {
  return elementNode('text', label, [
    showNode(true, false),
    xmlNode('objColor', { r: '0', g: '0', b: '0', alpha: '0' }),
    layerNode(0),
    labelModeNode(0),
    xmlNode('font', { serif: 'false', size: '0', style: '0' }),
    xmlNode('startPoint', { x: formatNumber(position.x), y: formatNumber(position.y), z: '1' }),
    xmlNode('isLaTeX', { val: 'false' }),
  ]);
}

function point3dElement(label: string, point: readonly [number, number, number], options: { shown: boolean; auxiliary?: boolean; color: RgbColor }): XmlNode {
  return elementNode('point3d', label, [
    showNode(options.shown, false),
    xmlNode('objColor', { r: String(options.color.r), g: String(options.color.g), b: String(options.color.b), alpha: '0' }),
    layerNode(0),
    xmlNode('labelOffset', { x: '5', y: '-5' }),
    labelModeNode(0),
    ...(options.auxiliary ? [xmlNode('auxiliary', { val: 'true' })] : []),
    coordsNode({ x: point[0], y: point[1], z: point[2], w: 1 }),
    xmlNode('pointSize', { val: '3' }),
  ]);
}

function numericElement(label: string, value: number, options: { shown: boolean; slider?: { min: number; max: number; index: number } }): XmlNode {
  const children: XmlNode[] = [
    doubleValueNode('value', value),
    showNode(options.shown, false),
    xmlNode('objColor', { r: '0', g: '0', b: '0', alpha: '0.1' }),
    layerNode(0),
    labelModeNode(0),
  ];
  if (options.slider) {
    children.push(xmlNode('slider', {
      min: formatNumber(options.slider.min),
      max: formatNumber(options.slider.max),
      width: '3',
      x: '20',
      y: String(20 + options.slider.index * 36),
      horizontal: 'true',
      fixed: 'false',
      showAlgebra: 'true',
    }));
  }
  return elementNode('numeric', label, children);
}

function sphereSliderRange(value: number): { min: number; max: number } {
  if (value >= 0) return { min: 0, max: Math.max(1, Number((value * 2 + 1).toFixed(6))) };
  return { min: Number((value * 2 - 1).toFixed(6)), max: 0 };
}

function matrixNode(attrs: Record<string, string>): XmlNode {
  const ordered: Record<string, string> = {};
  for (const key of QUADRIC_ATTRS) ordered[key] = attrs[key] ?? '0';
  return xmlNode('matrix', ordered);
}

const IDENTITY_EIGENVECTORS: Record<string, string> = {
  x0: '1', y0: '0', z0: '0',
  x1: '0', y1: '1', z1: '0',
  x2: '0', y2: '0', z2: '1',
};

function exportSphere(
  items: GgbItem[],
  entity: Entity,
  labels: LabelAllocator,
): void {
  const mesh = entity.components.mesh;
  const transform = entity.components.transform;
  if (!mesh || !transform || mesh.radius <= 0) return;
  const radius = mesh.radius;
  const center = editorToGgb(transform.position);
  const color = materialColor(entity);

  // 半径数值元素（Sphere 命令的第二个输入）
  const radiusLabel = labels.next('r');
  items.push({ kind: 'element', element: { type: 'numeric', label: radiusLabel, node: numericElement(radiusLabel, radius, { shown: false }) } });
  // 球心空间点
  const pointLabel = labels.next('P');
  items.push({
    kind: 'element',
    element: { type: 'point3d', label: pointLabel, node: point3dElement(pointLabel, center, { shown: false, color: materialColor(entity) }) },
  });
  // Sphere(球心, 半径) → quadric
  const sphereLabel = labels.next('s');
  items.push({ kind: 'command', command: { name: 'Sphere', input: { a0: pointLabel, a1: radiusLabel }, output: { a0: sphereLabel } } });
  const { attrs } = sphereQuadric(center, radius);
  const rgb = color;
  items.push({
    kind: 'element',
    element: {
      type: 'quadric',
      label: sphereLabel,
      node: elementNode('quadric', sphereLabel, [
        showNode(true, false),
        colorNode(rgb.r, rgb.g, rgb.b, 0.55),
        layerNode(0),
        labelModeNode(0),
        xmlNode('eqnStyle', { style: 'specific' }),
        xmlNode('eigenvectors', IDENTITY_EIGENVECTORS),
        matrixNode(attrs),
      ]),
    },
  });
}

function exportPoint3d(items: GgbItem[], entity: Entity, labels: LabelAllocator): void {
  const transform = entity.components.transform;
  if (!transform) return;
  const label = labels.next('P');
  items.push({
    kind: 'element',
    element: {
      type: 'point3d',
      label,
      node: point3dElement(label, editorToGgb(transform.position), { shown: true, color: materialColor(entity) }),
    },
  });
}

/** Prism(A,B,C,D,E) 的 22 个输出按官方样例顺序：多面体、3 个顶面点、6 个面、12 条棱。 */
const PRISM_OUTPUT_TYPES = [
  'polyhedron',
  'point3d', 'point3d', 'point3d',
  'polygon3d', 'polygon3d', 'polygon3d', 'polygon3d', 'polygon3d', 'polygon3d',
  'segment3d', 'segment3d', 'segment3d', 'segment3d', 'segment3d', 'segment3d',
  'segment3d', 'segment3d', 'segment3d', 'segment3d', 'segment3d', 'segment3d',
] as const;

function exportBox(items: GgbItem[], entity: Entity, labels: LabelAllocator): boolean {
  const mesh = entity.components.mesh;
  const transform = entity.components.transform;
  if (!mesh || !transform) return false;
  const width = Math.max(0.001, mesh.width);
  const height = Math.max(0.001, mesh.height);
  const depth = Math.max(0.001, mesh.depth);
  const [px, py, pz] = transform.position;
  const x0 = px - width / 2;
  const x1 = px + width / 2;
  const y0 = py - height / 2;
  const z0 = pz - depth / 2;
  const z1 = pz + depth / 2;
  const rgb = materialColor(entity);

  // 底面 4 点 + 平移得到顶面基准点（编辑器 y 轴向上 = GeoGebra z 轴向上）
  const baseEditor: [number, number, number][] = [
    [x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0],
  ];
  const topEditor: [number, number, number] = [x0, y0 + height, z1];
  const baseLabels = baseEditor.map(() => labels.next('B'));
  const topLabel = labels.next('B');
  baseEditor.forEach((point, index) => {
    items.push({
      kind: 'element',
      element: { type: 'point3d', label: baseLabels[index], node: point3dElement(baseLabels[index], editorToGgb(point), { shown: false, color: rgb }) },
    });
  });
  items.push({
    kind: 'element',
    element: { type: 'point3d', label: topLabel, node: point3dElement(topLabel, editorToGgb(topEditor), { shown: false, auxiliary: true, color: rgb }) },
  });

  const outputs = PRISM_OUTPUT_TYPES.map(() => labels.next('F'));
  items.push({
    kind: 'command',
    command: {
      name: 'Prism',
      input: { a0: baseLabels[0], a1: baseLabels[1], a2: baseLabels[2], a3: baseLabels[3], a4: topLabel },
      output: Object.fromEntries(outputs.map((label, index) => [`a${index}`, label])),
    },
  });

  const lineHidden = (): XmlNode => xmlNode('lineStyle', { thickness: '2', type: '0', typeHidden: '1' });
  outputs.forEach((label, index) => {
    const type = PRISM_OUTPUT_TYPES[index];
    const common = [showNode(type === 'polyhedron' || type === 'polygon3d', false), colorNode(rgb.r, rgb.g, rgb.b, 0.55), layerNode(2), labelModeNode(0)];
    if (type === 'polyhedron') {
      items.push({ kind: 'element', element: { type, label, node: elementNode(type, label, [lineHidden(), ...common]) } });
    } else if (type === 'point3d') {
      items.push({ kind: 'element', element: { type, label, node: elementNode(type, label, [showNode(false, false), colorNode(rgb.r, rgb.g, rgb.b, 0), layerNode(2), labelModeNode(0), xmlNode('auxiliary', { val: 'true' }), xmlNode('pointSize', { val: '3' })]) } });
    } else {
      items.push({ kind: 'element', element: { type, label, node: elementNode(type, label, [lineHidden(), ...common, xmlNode('auxiliary', { val: 'true' })]) } });
    }
  });
  return true;
}

function orderedEntities(scene: SceneDocument): Entity[] {
  const result: Entity[] = [];
  const seen = new Set<string>();
  const visit = (id: string): void => {
    if (seen.has(id)) return;
    const entity = scene.entities[id];
    if (!entity) return;
    seen.add(id);
    result.push(entity);
    for (const child of entity.children) visit(child);
  };
  for (const id of scene.rootIds) visit(id);
  for (const id of Object.keys(scene.entities)) visit(id);
  return result;
}

function blockTextLines(block: TextBlock): string[] {
  if (isWidgetBlock(block)) {
    const summary = blockSummary(block).trim();
    return summary ? [summary] : [];
  }
  switch (block.type) {
    case 'heading':
    case 'paragraph':
    case 'callout':
      return block.text.trim() ? [block.text] : [];
    case 'textbox':
      return block.text.trim() ? [block.title.trim() ? `${block.title}\n${block.text}` : block.text] : [];
    case 'bullets':
      return block.items.length ? [block.items.join('\n')] : [];
    case 'stat':
      return [`${block.label}: ${block.value}`];
    case 'formula':
      return block.source.trim() ? [`${block.caption.trim() || '公式'}: ${block.source}`] : [];
    case 'stateText':
      return block.states.map((state) => state.text).filter((text) => text.trim());
    case 'button':
      return block.label.trim() ? [block.label] : [];
    case 'dropdown':
    case 'input':
    case 'checkbox':
    case 'slider':
      return block.label.trim() ? [block.label] : [];
    case 'shape':
    case 'scene3d':
      return [];
  }
}

function collectProjectTexts(project: ProjectDocument): string[] {
  const texts: string[] = [];
  project.pages.forEach((page) => {
    if (page.title.trim()) texts.push(page.title);
    for (const block of page.blocks) {
      for (const line of blockTextLines(block)) texts.push(line);
    }
  });
  return texts;
}

function exportTexts(items: GgbItem[], project: ProjectDocument, labels: LabelAllocator): number {
  const texts = collectProjectTexts(project);
  texts.forEach((text, index) => {
    const label = labels.next('T');
    items.push({ kind: 'expression', expression: { label, exp: encodeGgbTextExpression(text) } });
    items.push({
      kind: 'element',
      element: {
        type: 'text',
        label,
        node: textElementNode(label, { x: 20, y: 20 + index * 30 }),
      },
    });
  });
  return texts.length;
}

/**
 * 把编辑器项目映射为 GeoGebra 构造（GgbDocument）：
 * 场景球体 → 半径 numeric + 球心 point3d + Sphere 命令 + quadric（含矩阵）；
 * 盒体 → 5 个点 + Prism 命令 + 多面体 / 面 / 棱；
 * 小尺寸球体实体（导入时由 point3d 生成）还原为 point3d；
 * 项目变量 → 带滑动条的 numeric；页面文本 → text 元素。
 */
export function buildGgbDocument(project: ProjectDocument, options: { date?: string } = {}): BuiltGgbExport {
  const items: GgbItem[] = [];
  const warnings: string[] = [];
  const stats: GgbExportStats = { variables: 0, spheres: 0, points: 0, boxes: 0, texts: 0, scripts: 0, skippedEntities: 0 };

  const variableEntries = Object.entries(project.variables || {})
    .filter(([, value]) => Number.isFinite(value));
  const variableNames = variableEntries.map(([name]) => name).filter(isValidGgbLabel);
  const scriptLabels = reservedScriptLabels(project);
  const labels = createLabelAllocator([], [...RESERVED_LABELS, ...variableNames, ...scriptLabels]);

  variableEntries.forEach(([name, value], index) => {
    if (!isValidGgbLabel(name) || RESERVED_LABELS.includes(name)) {
      warnings.push(`变量「${name}」不是合法的 GeoGebra 标签，已跳过`);
      return;
    }
    items.push({
      kind: 'element',
      element: { type: 'numeric', label: name, node: numericElement(name, value, { shown: true, slider: { ...sphereSliderRange(value), index } }) },
    });
    stats.variables += 1;
  });

  for (const entity of orderedEntities(project.scene)) {
    if (!entity.visible) continue;
    const mesh = entity.components.mesh;
    if (!mesh) continue;
    if (mesh.shape === 'sphere') {
      if (mesh.radius > 0 && mesh.radius <= POINT_RADIUS_LIMIT) {
        exportPoint3d(items, entity, labels);
        stats.points += 1;
      } else if (mesh.radius > 0) {
        exportSphere(items, entity, labels);
        stats.spheres += 1;
      } else {
        warnings.push(`实体「${entity.name}」球体半径无效，已跳过`);
        stats.skippedEntities += 1;
      }
    } else if (mesh.shape === 'box') {
      exportBox(items, entity, labels);
      stats.boxes += 1;
    } else {
      warnings.push(`实体「${entity.name}」（${mesh.shape}）无法映射为 GeoGebra 对象，已跳过`);
      stats.skippedEntities += 1;
    }
  }

  stats.texts = exportTexts(items, project, labels);
  const attached = attachProjectScripts(items, project);
  stats.scripts = (project.scripts || []).filter((script) => script.code.trim()).length;
  warnings.push(...attached.warnings);
  const uses3D = stats.spheres + stats.points + stats.boxes > 0;
  const doc: GgbDocument = {
    format: '5.0',
    version: '5.0.786.0',
    app: 'classic',
    title: project.name || 'Web3D Studio 导出',
    author: '',
    date: options.date || new Date().toISOString().slice(0, 10),
    uses3D,
    ...(stats.scripts > 0 ? { scripting: { language: 'JavaScript', disabled: false, blocked: false } } : {}),
    items,
  };
  return { doc, stats, warnings, globalJavaScript: attached.globalJavaScript };
}
