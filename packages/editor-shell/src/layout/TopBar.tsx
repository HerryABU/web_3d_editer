import type { EngineId } from '@web3d/graph-model';
import { t } from '../app/localization.ts';

export interface TopBarProps {
  name: string;
  engine: EngineId;
  versions: Record<string, string>;
  onRename: (name: string) => void;
  onNewProject: (engine: EngineId) => void;
  onSave: () => void;
  onLoad: () => void;
  onPreview: () => void;
  onExport: () => void;
}

export function TopBar({ name, engine, versions, onRename, onNewProject, onSave, onLoad, onPreview, onExport }: TopBarProps) {
  return (
    <header className="top-bar">
      <div className="brand">Web 3D Visual Code Editor</div>
      <label className="field">
        <span>{t('ui.projectName')}</span>
        <input value={name} onChange={(e) => onRename(e.target.value)} />
      </label>
      <label className="field">
        <span>{t('ui.engine')}</span>
        <select value={engine} onChange={(e) => onNewProject(e.target.value as EngineId)}>
          <option value="babylonjs">Babylon.js</option>
          <option value="threejs">Three.js</option>
          <option value="playcanvas">PlayCanvas</option>
        </select>
      </label>
      <div className="version-indicator">
        {Object.entries(versions).map(([lib, version]) => <span key={lib}>{lib}@{version}</span>)}
      </div>
      <div className="top-actions">
        <button onClick={onSave}>{t('ui.save')}</button>
        <button onClick={onLoad}>{t('ui.load')}</button>
        <button className="primary" onClick={onPreview}>{t('ui.preview')}</button>
        <button className="primary" onClick={onExport}>{t('ui.export')}</button>
      </div>
    </header>
  );
}
