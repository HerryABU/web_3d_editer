import type { ProjectMode, UiFramework } from '@web3d/project-model';
import {
  PROJECT_MODE_CATALOG, UI_FRAMEWORK_CATALOG, modeDescriptor,
  type ProjectDocument,
} from '@web3d/project-model';
import type { ViewportEngine, ViewportProjection } from '@web3d/scene-model';
import type { HtmlExportChoice } from '../app/html-export.ts';
import { t } from '../app/localization.ts';
import type { ThemeMode } from '../theme/theme-mode.ts';
import { DesktopBadge } from './desktop/DesktopBadge.tsx';
import { ExportPanel } from './export/ExportPanel.tsx';
import { TemplateGallery } from './templates/TemplateGallery.tsx';
import { ThemeToggle } from './theme/ThemeToggle.tsx';

export interface TopBarProps {
  project: ProjectDocument;
  theme: ThemeMode;
  canUndo: boolean;
  canRedo: boolean;
  playing: boolean;
  projection: ViewportProjection;
  versions: Record<string, string>;
  onRename: (name: string) => void;
  onModeChange: (mode: ProjectMode) => void;
  onFrameworkChange: (framework: UiFramework) => void;
  onNewProject: (engine: ViewportEngine) => void;
  onCreateFromTemplate: (templateId: string, framework: UiFramework, engine: ViewportEngine) => void;
  onUndo: () => void;
  onRedo: () => void;
  onProjection: (view: ViewportProjection) => void;
  onPlay: () => void;
  onStop: () => void;
  onToggleTheme: () => void;
  onSave: () => void;
  onLoad: () => void;
  onExport: () => void;
  onExportHtml: (choice: HtmlExportChoice) => void;
  onExportPdf: () => void;
  onExportGgb: () => void;
  canExportPdf: boolean;
}

export function TopBar(props: TopBarProps) {
  const { project } = props;
  const scene = project.scene;
  const mode = modeDescriptor(project.mode);
  return (
    <header className="top-bar">
      <div className="brand">WEB 3D STUDIO</div>
      <DesktopBadge />
      <TemplateGallery
        currentEngine={scene.engine}
        currentFramework={project.framework}
        onCreate={props.onCreateFromTemplate}
      />
      <label className="field">
        <span>{t('ui.projectName')}</span>
        <input value={project.name} onChange={(e) => props.onRename(e.target.value)} />
      </label>
      <label className="field field-mode" title={mode.summary}>
        <span>{t('ui.mode')}</span>
        <select value={project.mode} onChange={(e) => props.onModeChange(e.target.value as ProjectMode)}>
          {PROJECT_MODE_CATALOG.map((entry) => (
            <option key={entry.id} value={entry.id}>{entry.icon} {entry.label}</option>
          ))}
        </select>
      </label>
      <label className="field field-framework" title="动态文本与交互界面生成的框架（独立项目输出 React 或 Vue 源码）">
        <span>{t('ui.framework')}</span>
        <select value={project.framework} onChange={(e) => props.onFrameworkChange(e.target.value as UiFramework)}>
          {UI_FRAMEWORK_CATALOG.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.label} {entry.version}{entry.recommended ? ` ★${t('ui.recommended')}` : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{t('ui.engine')}</span>
        <select value={scene.engine} onChange={(e) => props.onNewProject(e.target.value as ViewportEngine)}>
          <option value="threejs">Three.js</option>
          <option value="babylonjs">Babylon.js</option>
        </select>
      </label>
      <div className="toolbar-group">
        <button disabled={!props.canUndo} onClick={props.onUndo} title="Ctrl+Z">{t('ui.undo')}</button>
        <button disabled={!props.canRedo} onClick={props.onRedo} title="Ctrl+Y">{t('ui.redo')}</button>
      </div>
      <div className="toolbar-group">
        <select value={props.projection} onChange={(e) => props.onProjection(e.target.value as ViewportProjection)} title="视口投影方式">
          <option value="perspective">透视</option>
          <option value="top">顶视图</option>
          <option value="front">前视图</option>
          <option value="right">右视图</option>
        </select>
      </div>
      <div className="version-indicator">
        {(scene.engine === 'threejs' ? ['three', '@dimforge/rapier3d-compat'] : ['@babylonjs/core', '@babylonjs/havok']).map((name) => (
          <span key={name}>{name}@{props.versions[name] || '-'}</span>
        ))}
      </div>
      <div className="top-actions">
        <ThemeToggle theme={props.theme} onToggle={props.onToggleTheme} />
        {props.playing
          ? <button className="danger" onClick={props.onStop}>■ {t('ui.stop')}</button>
          : <button className="play" onClick={props.onPlay}>▶ {t('ui.play')}</button>}
        <button onClick={props.onSave}>{t('ui.save')}</button>
        <button onClick={props.onLoad} data-load title="加载 .web3d.json 项目或 GeoGebra .ggb 文件">{t('ui.load')}</button>
        <button onClick={props.onExportGgb} data-export-ggb title="导出为 GeoGebra .ggb（球体 / 盒体 / 变量滑动条 / 页面文本）">{t('ui.exportGgb')}</button>
        <ExportPanel
          project={project}
          canRenderPdf={props.canExportPdf}
          onExportHtml={props.onExportHtml}
          onExportPdf={props.onExportPdf}
        />
        <button className="primary" onClick={props.onExport} title="生成独立 Vite 项目（React 或 Vue）并打包为 ZIP">导出 ZIP / 源码</button>
      </div>
    </header>
  );
}
