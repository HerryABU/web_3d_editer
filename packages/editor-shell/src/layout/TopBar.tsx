import type { ProjectDocument } from '@web3d/project-model';
import { t } from '../app/localization.ts';
import type { ThemeMode } from '../theme/theme-mode.ts';
import { DesktopBadge } from './desktop/DesktopBadge.tsx';
import { ThemeToggle } from './theme/ThemeToggle.tsx';

/** Office 式标题栏：只保留项目名与撤销/重做/主题，其余功能全部放进下方选项卡。 */
export interface TopBarProps {
  project: ProjectDocument;
  theme: ThemeMode;
  canUndo: boolean;
  canRedo: boolean;
  onRename: (name: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleTheme: () => void;
}

export function TopBar(props: TopBarProps) {
  return (
    <header className="top-bar office-title-bar">
      <div className="brand">WEB 3D STUDIO</div>
      <DesktopBadge />
      <label className="field">
        <span>{t('ui.projectName')}</span>
        <input data-project-name value={props.project.name} onChange={(e) => props.onRename(e.target.value)} />
      </label>
      <span className="office-title-hint">空白页起步 · 所有功能见下方选项卡</span>
      <div className="top-actions">
        <div className="toolbar-group">
          <button disabled={!props.canUndo} onClick={props.onUndo} title="Ctrl+Z">{t('ui.undo')}</button>
          <button disabled={!props.canRedo} onClick={props.onRedo} title="Ctrl+Y">{t('ui.redo')}</button>
        </div>
        <ThemeToggle theme={props.theme} onToggle={props.onToggleTheme} />
      </div>
    </header>
  );
}
