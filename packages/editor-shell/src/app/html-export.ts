/**
 * 编辑器「导出 HTML 成品 / PDF」的纯逻辑计划（不接触 DOM，便于单测）。
 * 成品形态：交互式 HTML → 3D HTML → 多页 HTML；单文件或多文件；逻辑预设 ppt / scroll / plain。
 */
import { compileGeneratedCode } from '@web3d/preview-runtime';
import {
  HTML_LOGIC_PRESETS, buildZip, defaultPresetFor, publishHtml, publishPdfSource,
  resolveHtmlPublishTier, sceneStageVendorAssets, slugify,
  type HtmlLogicPreset, type HtmlPptTransition, type HtmlPublishFormat, type HtmlPublishResult, type HtmlPublishTier,
} from '@web3d/project-codegen';
import type { ProjectDocument } from '@web3d/project-model';
import { compileScene } from '@web3d/scene-codegen';
import { loadVendorBase64, loadVendorText } from './vendor-assets.ts';

/** 预设选择："auto" 时按自动判定的层级取默认（多页 → PPT 翻页，单页 → 静态长页）。 */
export type HtmlPresetChoice = HtmlLogicPreset | 'auto';

export interface HtmlExportChoice {
  format: HtmlPublishFormat;
  preset: HtmlPresetChoice;
  /** PPT 放映翻页转场（仅 single-file + ppt 预设生效；缺省 slide） */
  transition?: HtmlPptTransition;
  /** 附带 GeoGebra 脚本与 ggbApplet 运行时（仅当项目含脚本时生效） */
  includeGgbScripts?: boolean;
}

export const DEFAULT_HTML_EXPORT_CHOICE: HtmlExportChoice = { format: 'single-file', preset: 'auto', transition: 'slide', includeGgbScripts: true };

/** 自动判定层级的展示名（编辑器导出面板与小节标签共用）。 */
export const HTML_TIER_LABELS: Record<HtmlPublishTier, string> = {
  interactive: '交互式 HTML',
  three: '3D HTML',
  multipage: '多页 HTML',
};

export interface HtmlExportPlan {
  /** html：单文件直接下载；zip：多文件打包（index.html + pages/* + assets/*） */
  kind: 'html' | 'zip';
  filename: string;
  result: HtmlPublishResult;
  /** kind === 'html' 时的单文件 HTML 文本 */
  html?: string;
  /** kind === 'zip' 时压缩包内的根目录名 */
  archiveRoot?: string;
}

export interface PdfExportPlan {
  filename: string;
  /** 交给桌面壳隐藏窗口渲染的完整 HTML（plain 平铺 + @media print 分页） */
  html: string;
  tier: HtmlPublishTier;
  pageCount: number;
  /** HTML 源的 UTF-8 字节数（用于日志与面板提示） */
  sizeBytes: number;
}

/** 预设的简短中文名（日志用）；"auto" 按实际解析结果展示。 */
export function presetLabel(preset: HtmlLogicPreset): string {
  return HTML_LOGIC_PRESETS.find((item) => item.id === preset)?.label ?? preset;
}

/** 翻页转场的中文名（日志用）。 */
export { pptTransitionLabel } from '@web3d/project-codegen';

function planForPublishResult(project: ProjectDocument, result: HtmlPublishResult): HtmlExportPlan {
  const stem = slugify(project.name, 'web3d-html');
  if (result.format === 'multi-file') {
    return { kind: 'zip', filename: `${stem}-html.zip`, result, archiveRoot: stem };
  }
  return { kind: 'html', filename: `${stem}.html`, result, html: result.files[0].content };
}

/** 计算导出计划：自动判定层级 → 解析预设 → 生成单文件 HTML 或多文件产物（无 3D 舞台的同步版本）。 */
export function planHtmlExport(
  project: ProjectDocument,
  choice: HtmlExportChoice = DEFAULT_HTML_EXPORT_CHOICE,
): HtmlExportPlan {
  const tier = resolveHtmlPublishTier(project);
  const preset: HtmlLogicPreset = choice.preset === 'auto' ? defaultPresetFor(tier) : choice.preset;
  return planForPublishResult(project, publishHtml(project, {
    format: choice.format, preset, transition: choice.transition, includeGgbScripts: choice.includeGgbScripts,
  }));
}

/** 3D 舞台准备的可注入适配器（默认实现：compileScene + Rust/C++/Node 原生编译内核 + 编辑器 vendor 资源）。 */
export interface SceneStageAdapters {
  /** 场景 TS 源码 → 浏览器可执行 ESM */
  transpileScene?: (sceneCode: string) => Promise<string>;
  loadVendorText?: (name: string) => Promise<string>;
  loadVendorBase64?: (name: string) => Promise<string>;
}

export interface PreparedSceneStage {
  sceneStage: { code: string };
  vendor: Record<string, string>;
}

/**
 * 编译场景并收集 3D 舞台运行时资源；项目没有 scene3d 块时返回 null。
 * babylon + 物理：把场景代码里的 './vendor/havok.wasm' 换成为内联 data URL，成品无需单独分发 wasm。
 */
export async function prepareSceneStage(
  project: ProjectDocument,
  adapters: SceneStageAdapters = {},
): Promise<PreparedSceneStage | null> {
  const assets = sceneStageVendorAssets(project);
  if (assets.length === 0) return null;
  const compiled = await compileScene(project.scene);
  const transpile = adapters.transpileScene
    ?? (async (source: string) => (await compileGeneratedCode(source)).js);
  let code = await transpile(compiled.code);
  const loadText = adapters.loadVendorText ?? loadVendorText;
  const loadBase64 = adapters.loadVendorBase64 ?? loadVendorBase64;
  const vendor: Record<string, string> = {};
  for (const name of assets) vendor[name] = await loadText(name);
  if (project.scene.engine === 'babylonjs' && assets.includes('havok.mjs')) {
    const wasmUrl = `data:application/wasm;base64,${await loadBase64('havok.wasm')}`;
    code = code.split('./vendor/havok.wasm').join(wasmUrl);
  }
  return { sceneStage: { code }, vendor };
}

/**
 * 异步导出计划（编辑器实际使用的入口）：
 * 含 3D 演示块时准备真实 WebGL 舞台（场景编译 + vendor 运行时），其余情况等价于同步 planHtmlExport。
 */
export async function planHtmlExportLive(
  project: ProjectDocument,
  choice: HtmlExportChoice = DEFAULT_HTML_EXPORT_CHOICE,
  adapters: SceneStageAdapters = {},
): Promise<HtmlExportPlan> {
  const stage = await prepareSceneStage(project, adapters);
  if (!stage) return planHtmlExport(project, choice);
  const tier = resolveHtmlPublishTier(project);
  const preset: HtmlLogicPreset = choice.preset === 'auto' ? defaultPresetFor(tier) : choice.preset;
  const result = publishHtml(project, {
    format: choice.format,
    preset,
    transition: choice.transition,
    includeGgbScripts: choice.includeGgbScripts,
    sceneStage: stage.sceneStage,
    vendor: stage.vendor,
  });
  return planForPublishResult(project, result);
}

/** 多文件导出打包为 ZIP 字节（纯 store ZIP，路径统一以项目 slug 为根）。 */
export function buildHtmlExportArchive(plan: HtmlExportPlan): Uint8Array {
  const root = plan.archiveRoot || 'web3d-html';
  return buildZip(plan.result.files.map((file) => ({ path: `${root}/${file.path}`, content: file.content })));
}

/** PDF 导出计划：总是 plain 平铺单文件 + 打印分页样式（与屏幕上的 PPT / 滑动预设无关）。 */
export function planPdfExport(project: ProjectDocument): PdfExportPlan {
  const tier = resolveHtmlPublishTier(project);
  const html = publishPdfSource(project);
  return {
    filename: `${slugify(project.name, 'web3d-slides')}.pdf`,
    html,
    tier,
    pageCount: project.pages.length,
    sizeBytes: new TextEncoder().encode(html).length,
  };
}
