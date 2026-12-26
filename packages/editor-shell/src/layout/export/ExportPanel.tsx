import { useEffect, useRef, useState } from 'react';
import {
  HTML_LOGIC_PRESETS, HTML_PPT_TRANSITIONS, defaultPresetFor, hasGgbScripts, resolveHtmlPublishTier,
  type HtmlPptTransition, type HtmlPublishFormat,
} from '@web3d/project-codegen';
import type { ProjectDocument } from '@web3d/project-model';
import {
  DEFAULT_HTML_EXPORT_CHOICE, HTML_TIER_LABELS,
  type HtmlExportChoice, type HtmlPresetChoice,
} from '../../app/html-export.ts';

export interface ExportPanelProps {
  project: ProjectDocument;
  /** 桌面壳注入了 renderPdf 才可导出 PDF（浏览器版禁用并提示） */
  canRenderPdf: boolean;
  onExportHtml: (choice: HtmlExportChoice) => void;
  onExportPdf: () => void;
}

interface MenuPosition {
  top: number;
  right: number;
}

/**
 * 顶栏导出面板：
 * - 「导出 HTML」展开成品选项（打包方式 / 逻辑预设），展示自动判定的层级
 * - 「导出 PDF」走桌面壳 Chromium/Skia 矢量输出
 * 菜单用 fixed 定位挂到视口（顶栏自身 overflow 会裁剪绝对定位的弹层），滚动或缩放时自动收起。
 */
export function ExportPanel({ project, canRenderPdf, onExportHtml, onExportPdf }: ExportPanelProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<MenuPosition>({ top: 48, right: 12 });
  const [choice, setChoice] = useState<HtmlExportChoice>(DEFAULT_HTML_EXPORT_CHOICE);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tier = resolveHtmlPublishTier(project);
  const multiFile = choice.format === 'multi-file';
  const effectivePreset = choice.preset === 'auto' ? defaultPresetFor(tier) : choice.preset;
  /** 转场仅对单文件 + PPT 翻页预设生效 */
  const showTransition = !multiFile && effectivePreset === 'ppt';
  const ggbScriptCount = hasGgbScripts(project);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);

  const toggle = () => {
    if (!open) {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (rect) {
        setPosition({
          top: Math.round(rect.bottom + 8),
          right: Math.max(8, Math.round(window.innerWidth - rect.right)),
        });
      }
    }
    setOpen((value) => !value);
  };

  return (
    <div className="export-panel">
      <button
        ref={triggerRef}
        type="button"
        className={open ? 'active' : ''}
        data-export-toggle
        aria-expanded={open}
        onClick={toggle}
        title="发布为 HTML 成品：交互式 HTML / 3D HTML / 多页 HTML，单文件或多文件"
      >
        导出 HTML ▾
      </button>
      <button
        type="button"
        data-export-pdf
        disabled={!canRenderPdf}
        onClick={onExportPdf}
        title={canRenderPdf
          ? '用桌面壳 Chromium/Skia 输出矢量 PDF（每张幻灯片独立一页）'
          : '导出 PDF 需在桌面版 Web3D Studio 中使用'}
      >
        导出 PDF
      </button>
      {open ? (
        <div
          className="export-menu"
          role="dialog"
          aria-label="导出 HTML 成品"
          style={{ top: position.top, right: position.right }}
        >
          <p className="export-tier">
            自动判定层级：<strong data-export-tier={tier}>{HTML_TIER_LABELS[tier]}</strong>
            <span> · {project.pages.length} 页</span>
          </p>
          <label className="export-row">
            <span>打包方式</span>
            <select
              data-export-format
              value={choice.format}
              onChange={(event) => setChoice({ ...choice, format: event.target.value as HtmlPublishFormat })}
            >
              <option value="single-file">单文件 HTML（样式与脚本内联，离线双击可开）</option>
              <option value="multi-file">多文件（每页独立 + assets，链接翻页、脱 JS 可用）</option>
            </select>
          </label>
          <label className="export-row" title={multiFile ? '多文件模式用页面链接翻页，预设仅对单文件生效' : '单文件内的交互逻辑预设'}>
            <span>逻辑预设</span>
            <select
              data-export-preset
              value={choice.preset}
              disabled={multiFile}
              onChange={(event) => setChoice({ ...choice, preset: event.target.value as HtmlPresetChoice })}
            >
              <option value="auto">自动（多页 → PPT 翻页 / 单页 → 静态长页）</option>
              {HTML_LOGIC_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id} title={preset.summary}>{preset.label}</option>
              ))}
            </select>
          </label>
          {showTransition ? (
            <label className="export-row" title="翻页入场动画（尊重系统「减少动态效果」设置）">
              <span>翻页转场</span>
              <select
                data-export-transition
                value={choice.transition || 'slide'}
                onChange={(event) => setChoice({ ...choice, transition: event.target.value as HtmlPptTransition })}
              >
                {HTML_PPT_TRANSITIONS.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </label>
          ) : null}
          {ggbScriptCount > 0 ? (
            <label className="export-row" title="把导入的 GeoGebra 全局 JS / 对象脚本与 ggbApplet 运行时一起写入 HTML 成品">
              <span>GeoGebra 脚本</span>
              <span className="export-check">
                <input
                  type="checkbox"
                  data-export-ggb-scripts
                  checked={choice.includeGgbScripts !== false}
                  onChange={(event) => setChoice({ ...choice, includeGgbScripts: event.target.checked })}
                />
                <em>{ggbScriptCount} 段脚本随 HTML 输出</em>
              </span>
            </label>
          ) : null}
          <p className="export-hint">
            交互式 HTML（文本 / 图形条 / 公式 / 状态机）→ 含 3D 演示块为 3D HTML → 多页为多页 HTML。
            3D 演示块会以真实 WebGL 舞台导出（场景代码与 three / rapier 等运行时内联进单文件或随多文件包的 vendor 目录输出）。
            PPT 翻页按演示放映设计：F / F5 全屏放映，O 幻灯片总览，方向键 / 空格 / 滚轮 / 按钮 / 触屏翻页，
            B / W 黑屏白屏，? 查看快捷键，顶部进度条与 #页码 深链。
            「加载」同时支持 .web3d.json 与 GeoGebra .ggb（含 geogebra_javascript.js / ggbscript / javascript 脚本）；「导出 GGB」把当前 3D 场景（球体 / 盒体）、变量滑动条、页面文本与脚本写回 GeoGebra 构造。
          </p>
          <div className="export-actions">
            <button
              type="button"
              className="primary"
              data-export-html-confirm
              onClick={() => {
                onExportHtml(choice);
                setOpen(false);
              }}
            >
              生成并下载
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
