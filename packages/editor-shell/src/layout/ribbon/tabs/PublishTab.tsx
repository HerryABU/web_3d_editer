import { HTML_LOGIC_PRESETS, HTML_PPT_TRANSITIONS } from '@web3d/project-codegen';
import type { HtmlExportChoice } from '../../../app/html-export.ts';
import type { OfficeRibbonActions } from '../types.ts';

/** 发布选项卡：包含 HTML 预设 / 转场 / 脚本开关与全部导出入口；由 OfficeRibbon 维护导出的 choice 状态。 */
export function PublishTab(props: {
  actions: OfficeRibbonActions;
  choice: HtmlExportChoice;
  onChangeChoice: (choice: HtmlExportChoice) => void;
}) {
  const { actions: a, choice, onChangeChoice } = props;
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group ribbon-group-grow">
        <span className="ribbon-group-title">成品 HTML（单文件 / 多文件）</span>
        <div className="ribbon-group-row">
          <label className="office-select">打包
            <select data-export-format value={choice.format} onChange={(e) => onChangeChoice({ ...choice, format: e.target.value as 'single-file' | 'multi-file' })}>
              <option value="single-file">单文件 HTML</option>
              <option value="multi-file">多文件 ZIP</option>
            </select>
          </label>
          <label className="office-select">预设
            <select data-export-preset value={choice.preset} onChange={(e) => onChangeChoice({ ...choice, preset: e.target.value as HtmlExportChoice['preset'] })}>
              <option value="auto">自动</option>
              {HTML_LOGIC_PRESETS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <label className="office-select">转场
            <select data-export-transition value={choice.transition || 'slide'} onChange={(e) => onChangeChoice({ ...choice, transition: e.target.value as 'slide' | 'fade' | 'zoom' | 'none' })}>
              {HTML_PPT_TRANSITIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <label className="office-check" title="附带 GeoGebra 脚本与 ggbApplet 运行时">
            <input type="checkbox" data-export-ggb-scripts checked={choice.includeGgbScripts !== false} onChange={(e) => onChangeChoice({ ...choice, includeGgbScripts: e.target.checked })} />
            GeoGebra 脚本
          </label>
          <button className="ribbon-command accent" data-export-html-confirm onClick={() => a.onExportHtml(choice)}>生成并下载 HTML</button>
        </div>
      </div>
      <div className="ribbon-group">
        <span className="ribbon-group-title">页面个数 / 成品形态</span>
        <div className="ribbon-group-row">
          <label className="office-select">形态
            <select data-output-mode value={a.project.outputMode || 'multi-html'} onChange={(e) => a.onOutputMode(e.target.value as 'spa' | 'multi-html')}>
              <option value="multi-html">多 HTML（{a.project.pages.length} 文件）</option>
              <option value="spa">SPA 单页应用（{a.project.pages.length} 步骤）</option>
            </select>
          </label>
        </div>
      </div>
      <div className="ribbon-group">
        <span className="ribbon-group-title">导出 / 放映</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command" data-export-pdf disabled={!a.canExportPdf} onClick={a.onExportPdf}>导出 PDF</button>
          <button className="ribbon-command" data-export-ggb onClick={a.onExportGgb}>导出 GGB</button>
          <button className="ribbon-command" data-export-zip onClick={a.onExportZip}>导出 ZIP / 源码</button>
          {a.playing
            ? <button className="ribbon-command danger" onClick={a.onStop}>■ 停止放映</button>
            : <button className="ribbon-command" onClick={a.onPlay}>▶ PPT 放映</button>}
        </div>
      </div>
    </div>
  );
}
