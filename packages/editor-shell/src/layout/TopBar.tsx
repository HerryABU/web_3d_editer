import type { GizmoMode, SceneDocument, ViewportEngine, ViewportProjection } from '@web3d/scene-model';
import { t } from '../app/localization.ts';

export interface TopBarProps {
  scene: SceneDocument;
  canUndo: boolean;
  canRedo: boolean;
  playing: boolean;
  wireframe: boolean;
  gizmoMode: GizmoMode;
  projection: ViewportProjection;
  versions: Record<string, string>;
  onRename: (name: string) => void;
  onNewProject: (engine: ViewportEngine) => void;
  onUndo: () => void;
  onRedo: () => void;
  onGizmo: (mode: GizmoMode) => void;
  onProjection: (view: ViewportProjection) => void;
  onToggleWireframe: () => void;
  onPlay: () => void;
  onStop: () => void;
  onSave: () => void;
  onLoad: () => void;
  onExport: () => void;
}

export function TopBar(props: TopBarProps) {
  const { scene } = props;
  return (
    <header className="top-bar">
      <div className="brand">WEB 3D STUDIO</div>
      <label className="field">
        <span>{t('ui.projectName')}</span>
        <input value={scene.name} onChange={(e) => props.onRename(e.target.value)} />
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
        {(['translate', 'rotate', 'scale'] as const).map((mode, index) => (
          <button
            key={mode}
            className={props.gizmoMode === mode && !props.playing ? 'active' : ''}
            onClick={() => props.onGizmo(mode)}
            title={`${mode} (Q/W/E)`}
          >
            {['移动 W', '旋转 E', '缩放 R'][index]}
          </button>
        ))}
      </div>
      <div className="toolbar-group">
        <select value={props.projection} onChange={(e) => props.onProjection(e.target.value as ViewportProjection)}>
          <option value="perspective">透视</option>
          <option value="top">顶视图</option>
          <option value="front">前视图</option>
          <option value="right">右视图</option>
        </select>
        <button className={props.wireframe ? 'active' : ''} onClick={props.onToggleWireframe}>{t('ui.wireframe')}</button>
      </div>
      <div className="version-indicator">
        {(scene.engine === 'threejs' ? ['three', '@dimforge/rapier3d-compat'] : ['@babylonjs/core', '@babylonjs/havok']).map((name) => (
          <span key={name}>{name}@{props.versions[name] || '-'}</span>
        ))}
      </div>
      <div className="top-actions">
        {props.playing
          ? <button className="danger" onClick={props.onStop}>■ {t('ui.stop')}</button>
          : <button className="play" onClick={props.onPlay}>▶ {t('ui.play')}</button>}
        <button onClick={props.onSave}>{t('ui.save')}</button>
        <button onClick={props.onLoad}>{t('ui.load')}</button>
        <button className="primary" onClick={props.onExport}>{t('ui.export')}</button>
      </div>
    </header>
  );
}
