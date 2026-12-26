/**
 * 编辑器「导出 HTML 成品 / PDF」的纯逻辑计划（不接触 DOM，便于单测）。
 * 成品形态：交互式 HTML → 3D HTML → 多页 HTML；单文件或多文件；逻辑预设 ppt / scroll / plain。
 */
import {
  HTML_LOGIC_PRESETS, buildZip, defaultPresetFor, publishHtml, publishPdfSource,
  resolveHtmlPublishTier, slugify,
  type HtmlLogicPreset, type HtmlPublishFormat, type HtmlPublishResult, type HtmlPublishTier,
} from '@web3d/project-codegen';
import type { ProjectDocument } from '@web3d/project-model';

/** 预设选择："auto" 时按自动判定的层级取默认（多页 → PPT 翻页，单页 → 静态长页）。 */
export type HtmlPresetChoice = HtmlLogicPreset | 'auto';

export interface HtmlExportChoice {
  format: HtmlPublishFormat;
  preset: HtmlPresetChoice;
}

export const DEFAULT_HTML_EXPORT_CHOICE: HtmlExportChoice = { format: 'single-file', preset: 'auto' };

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

/** 计算导出计划：自动判定层级 → 解析预设 → 生成单文件 HTML 或多文件产物。 */
export function planHtmlExport(
  project: ProjectDocument,
  choice: HtmlExportChoice = DEFAULT_HTML_EXPORT_CHOICE,
): HtmlExportPlan {
  const tier = resolveHtmlPublishTier(project);
  const preset: HtmlLogicPreset = choice.preset === 'auto' ? defaultPresetFor(tier) : choice.preset;
  const result = publishHtml(project, { format: choice.format, preset });
  const stem = slugify(project.name, 'web3d-html');
  if (result.format === 'multi-file') {
    return { kind: 'zip', filename: `${stem}-html.zip`, result, archiveRoot: stem };
  }
  return { kind: 'html', filename: `${stem}.html`, result, html: result.files[0].content };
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
