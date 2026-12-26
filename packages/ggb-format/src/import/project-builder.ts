import {
  blankPage, createBlankProject, createBlock, nextId,
  type PageDocument, type ProjectDocument, type TextBlock, type UiFramework,
} from '@web3d/project-model';
import type { ViewportEngine } from '@web3d/scene-model';
import type { GgbDocument } from '../geogebra/model.ts';
import { ggbTypeLabel, scanGgbDocument, type GgbScan, type ScannedGeometry } from './scan.ts';
import { buildImportedScene, type ImportedSceneSummary } from './scene-builder.ts';

export interface ImportOptions {
  engine?: ViewportEngine;
  framework?: UiFramework;
  /** 覆盖项目名（默认取 geogebra.xml 的 construction title） */
  name?: string;
}

export interface ImportedGgbProject {
  project: ProjectDocument;
  scan: GgbScan;
  scene: ImportedSceneSummary;
  warnings: string[];
}

function geometryLine(item: ScannedGeometry): string {
  const label = `${item.label}（${ggbTypeLabel(item.type)}）`;
  return item.description ? `${label}：${item.description}` : label;
}

function formatCount(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)));
}

function buildSummary(doc: GgbDocument, scan: GgbScan, scene: ImportedSceneSummary): string {
  const typeSummary = Object.entries(scan.countsByType)
    .sort((left, right) => right[1] - left[1])
    .map(([type, count]) => `${ggbTypeLabel(type)} ${count}`)
    .join('、');
  const mapped = scene.spheres || scene.points
    ? ` · 已映射到 3D 场景：球体 ${scene.spheres} 个、点 ${scene.points} 个`
    : ' · 没有可映射进 3D 场景的球体 / 空间点';
  return `来自 GeoGebra ${doc.version || ''}（format ${doc.format || '5.0'}），共 ${scan.totalElements} 个对象：${typeSummary || '无'}${mapped}。`;
}

function collectWarnings(scan: GgbScan, scene: ImportedSceneSummary): string[] {
  const warnings: string[] = [];
  const flat = scan.geometry.filter((item) => !item.type.endsWith('3d') && item.type !== 'polyhedron');
  if (flat.length > 0) {
    warnings.push(`有 ${flat.length} 个 2D / 平面对象只保留在页面摘要中，未映射进 3D 场景`);
  }
  if (scan.polyhedronCount > 0) {
    warnings.push(`有 ${scan.polyhedronCount} 个多面体未逐面重建为 3D 实体`);
  }
  if (scene.skipped.length > 0) {
    warnings.push(`未映射：${scene.skipped.slice(0, 6).join('、')}${scene.skipped.length > 6 ? ` 等 ${scene.skipped.length} 项` : ''}`);
  }
  return warnings;
}

/**
 * GgbDocument → ProjectDocument：以一张空白项目页起步，把数值写入变量表，
 * 文本 / 函数 / 数值 / 几何对象整理成页面摘要，可映射的球体与空间点放进 3D 场景。
 */
export function buildImportedProject(doc: GgbDocument, options: ImportOptions = {}): ImportedGgbProject {
  const engine = options.engine || 'threejs';
  const title = (options.name || doc.title || '').trim() || 'GeoGebra 导入';
  const scan = scanGgbDocument(doc);
  const scene = buildImportedScene(doc, engine);
  const warnings = collectWarnings(scan, scene);

  const blocks: TextBlock[] = [];
  const push = (type: Parameters<typeof createBlock>[0], seed?: Partial<TextBlock>): void => {
    const base = createBlock(type, nextId('b'));
    blocks.push(seed ? ({ ...base, ...seed, id: base.id, type } as TextBlock) : base);
  };

  push('heading', { text: title, level: 1 });
  push('paragraph', { text: buildSummary(doc, scan, scene) });
  if (warnings.length > 0) {
    push('callout', { text: `导入说明：${warnings.join('；')}。`, tone: 'warn' });
  }

  if (scene.spheres > 0 || scene.points > 0) {
    push('scene3d', {
      title: '3D 场景（GeoGebra 导入）',
      caption: '拖拽旋转 · 滚轮缩放 · 球体 / 空间点已按原坐标映射',
      height: 420,
    });
  } else if (scan.totalElements > 0) {
    push('callout', { text: '此 GeoGebra 文件不含可直接映射的 3D 球体或空间点，内容以页面摘要形式保留。', tone: 'info' });
  }

  for (const item of scan.texts) {
    push('textbox', { title: item.label, text: item.text, dynamic: false });
  }

  if (scan.functions.length > 0) {
    push('heading', { text: '函数', level: 2 });
    push('bullets', { items: scan.functions.map((item) => `${item.label}：${item.expression}`) });
  }

  if (scan.numerics.length > 0) {
    push('heading', { text: '数值与滑动条', level: 2 });
    push('bullets', {
      items: scan.numerics.map((item) => {
        const range = item.slider
          ? `（滑动条 ${item.min !== undefined ? formatCount(item.min) : '?'} ~ ${item.max !== undefined ? formatCount(item.max) : '?'}）`
          : '';
        return `${item.label} = ${formatCount(item.value)}${range}`;
      }),
    });
  }

  if (scan.geometry.length > 0) {
    push('heading', { text: '几何对象', level: 2 });
    push('bullets', { items: scan.geometry.map(geometryLine) });
  }

  const page: PageDocument = { ...blankPage('project', title), blocks };
  const variables = scan.numerics.reduce<Record<string, number>>((acc, item) => {
    const key = item.label.trim();
    if (key) acc[key] = item.value;
    return acc;
  }, {});

  const base = createBlankProject({
    mode: 'project',
    framework: options.framework || 'react',
    engine,
    name: title,
    scene: scene.scene,
  });
  const project: ProjectDocument = {
    ...base,
    pages: [page],
    ...(Object.keys(variables).length > 0 ? { variables } : {}),
  };
  return { project, scan, scene, warnings };
}
