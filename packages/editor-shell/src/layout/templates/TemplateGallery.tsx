import { useState } from 'react';
import {
  PROJECT_MODE_CATALOG, PROJECT_TEMPLATE_CATALOG, UI_FRAMEWORK_CATALOG, modeDescriptor,
  type ProjectTemplateDescriptor, type UiFramework,
} from '@web3d/project-model';
import type { ViewportEngine } from '@web3d/scene-model';
import { t } from '../../app/localization.ts';

export interface TemplateGalleryProps {
  currentEngine: ViewportEngine;
  currentFramework: UiFramework;
  onCreate: (templateId: string, framework: UiFramework, engine: ViewportEngine) => void;
}

function templatesOfMode(mode: ProjectTemplateDescriptor['mode']): ProjectTemplateDescriptor[] {
  return PROJECT_TEMPLATE_CATALOG.filter((template) => template.mode === mode);
}

/**
 * 傻瓜式「模板新建」：选一个成套模板（汇报 / 课件 / 发布 / 关卡 / 3D 项目 / 小演示）
 * + 动态文本框架 + 渲染引擎，一步创建可直接使用的项目。
 */
export function TemplateGallery(props: TemplateGalleryProps) {
  const [open, setOpen] = useState(false);
  const [framework, setFramework] = useState<UiFramework>(props.currentFramework);
  const [engine, setEngine] = useState<ViewportEngine>(props.currentEngine);

  const pick = (templateId: string) => {
    setOpen(false);
    props.onCreate(templateId, framework, engine);
  };

  return (
    <div className="template-gallery">
      <button className="template-trigger" onClick={() => setOpen((value) => !value)} title="从现成模板一键新建项目（PPT 式模板库）">
        ✨ {t('ui.templates')}
      </button>
      {open && (
        <>
          <div className="template-backdrop" onClick={() => setOpen(false)} />
          <div className="template-panel" role="dialog" aria-label="模板库">
            <div className="template-panel-head">
              <strong>选一个模板，马上开始</strong>
              <label className="template-option">
                <span>{t('ui.framework')}</span>
                <select value={framework} onChange={(e) => setFramework(e.target.value as UiFramework)}>
                  {UI_FRAMEWORK_CATALOG.map((entry) => (
                    <option key={entry.id} value={entry.id}>{entry.label} {entry.version}</option>
                  ))}
                </select>
              </label>
              <label className="template-option">
                <span>{t('ui.engine')}</span>
                <select value={engine} onChange={(e) => setEngine(e.target.value as ViewportEngine)}>
                  <option value="threejs">Three.js</option>
                  <option value="babylonjs">Babylon.js</option>
                </select>
              </label>
            </div>
            {PROJECT_MODE_CATALOG.map((mode) => {
              const templates = templatesOfMode(mode.id);
              if (!templates.length) return null;
              return (
                <div className="template-group" key={mode.id}>
                  <div className="template-group-title">{mode.icon} {mode.label} · {modeDescriptor(mode.id).pageNoun}</div>
                  <div className="template-grid">
                    {templates.map((template) => (
                      <button
                        key={template.id}
                        className="template-card"
                        title={template.summary}
                        onClick={() => pick(template.id)}
                      >
                        <span className="template-card-icon">{template.icon}</span>
                        <span className="template-card-text">
                          <span className="template-card-label">{template.label}</span>
                          <span className="template-card-summary">{template.summary}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
