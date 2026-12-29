import { PREFABS } from '../../AssetsPanel.tsx';
import { COMPONENT_CATALOG } from '@web3d/scene-model';
import type { OfficeRibbonActions } from '../types.ts';

export function SceneTab(props: { actions: OfficeRibbonActions }) {
  const { actions: a } = props;
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group ribbon-group-grow">
        <span className="ribbon-group-title">3D 预制体（{PREFABS.length}）</span>
        <div className="ribbon-command-grid">
          {PREFABS.map((prefab) => (
            <button key={prefab.name} className="ribbon-command" data-prefab={prefab.name} onClick={() => a.onSpawnPrefab(prefab)}>
              <span className="ribbon-command-icon">{prefab.icon}</span>
              <span>{prefab.name}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="ribbon-group">
        <span className="ribbon-group-title">视口与组件（{COMPONENT_CATALOG.length} 类）</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command accent" data-open-scene-window onClick={a.onOpenSceneWindow}>独立窗口编辑 3D</button>
          <button className="ribbon-command" data-open-viewport onClick={a.onOpenViewport}>进入 3D 视口</button>
          <button className="ribbon-command" data-open-pages onClick={a.onOpenPages}>返回页面设计</button>
          <button className="ribbon-command" onClick={() => a.onOpenDrawer('scene')}>场景树 / 资源 / 数据表</button>
          <button className="ribbon-command" onClick={() => a.onOpenDrawer('inspector')}>对象检查器</button>
          <button className="ribbon-command" onClick={a.onToggleWireframe}>线框切换</button>
          <button className="ribbon-command" onClick={a.onFocus}>聚焦对象</button>
        </div>
        <div className="ribbon-group-row">
          <label className="office-select">Gizmo
            <select onChange={(e) => a.onGizmo(e.target.value as 'translate' | 'rotate' | 'scale')}>
              <option value="translate">移动 (W)</option><option value="rotate">旋转 (E)</option><option value="scale">缩放 (R)</option>
            </select>
          </label>
          <label className="office-select">投影
            <select value={a.project.scene.engine === 'threejs' ? 'perspective' : 'perspective'} onChange={(e) => a.onProjection(e.target.value as 'perspective' | 'top' | 'front' | 'right')}>
              <option value="perspective">透视</option><option value="top">顶视</option><option value="front">前视</option><option value="right">右视</option>
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}
