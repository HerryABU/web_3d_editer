import { PROJECT_MODE_CATALOG, UI_FRAMEWORK_CATALOG, type ProjectMode, type UiFramework } from '@web3d/project-model';
import { t } from '../../../app/localization.ts';
import { TemplateGallery } from '../../templates/TemplateGallery.tsx';
import type { OfficeRibbonActions } from '../types.ts';

export function FileTab(props: { actions: OfficeRibbonActions }) {
  const { actions: a } = props;
  const scene = a.project.scene;
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group">
        <span className="ribbon-group-title">新建</span>
        <div className="ribbon-group-row">
          <TemplateGallery currentEngine={scene.engine} currentFramework={a.project.framework} onCreate={a.onCreateFromTemplate} />
          <button className="ribbon-command" data-new-blank onClick={() => a.onNewProject(scene.engine)}>空白项目（Three.js）</button>
          <button className="ribbon-command" data-new-blank-babylon onClick={() => a.onNewProject('babylonjs')}>空白项目（Babylon.js）</button>
        </div>
      </div>
      <div className="ribbon-group">
        <span className="ribbon-group-title">打开 / 保存</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command" data-open-ast onClick={() => a.onOpenDrawer('ast')}>导入 / 编辑第三方 HTML（AST）</button>
          <button className="ribbon-command" data-load onClick={a.onLoad}>打开 .json / .ggb</button>
          <button className="ribbon-command" data-import-pptx onClick={a.onLoad}>导入 PPTX → HTML</button>
          <button className="ribbon-command" data-save onClick={a.onSave}>保存 .web3d.json</button>
          <button className="ribbon-command" onClick={a.onToggleTheme}>{a.theme === 'light' ? '切换深色主题' : '切换浅色主题'}</button>
        </div>
      </div>
      <div className="ribbon-group ribbon-group-grow">
        <span className="ribbon-group-title">项目设置</span>
        <div className="ribbon-group-row">
          <label className="office-select">模式
            <select value={a.project.mode} onChange={(e) => a.onModeChange(e.target.value as ProjectMode)}>
              {PROJECT_MODE_CATALOG.map((entry) => <option key={entry.id} value={entry.id}>{entry.icon} {entry.label}</option>)}
            </select>
          </label>
          <label className="office-select">{t('ui.framework')}
            <select value={a.project.framework} onChange={(e) => a.onFrameworkChange(e.target.value as UiFramework)}>
              {UI_FRAMEWORK_CATALOG.map((entry) => <option key={entry.id} value={entry.id}>{entry.label} {entry.version}</option>)}
            </select>
          </label>
          <label className="office-select">{t('ui.engine')}
            <select value={scene.engine} onChange={(e) => a.onNewProject(e.target.value as 'threejs' | 'babylonjs')}>
              <option value="threejs">Three.js</option>
              <option value="babylonjs">Babylon.js</option>
            </select>
          </label>
          <button className="ribbon-command" data-open-update onClick={() => a.onOpenDrawer('update')}>检查 GitHub 更新</button>
          <button className="ribbon-command" data-open-console onClick={() => a.onOpenDrawer('console')}>生成代码 / 控制台 / 数据表</button>
        </div>
      </div>
    </div>
  );
}
