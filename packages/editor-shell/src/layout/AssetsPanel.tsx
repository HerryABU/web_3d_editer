import type { ComponentType, SceneDocument } from '@web3d/scene-model';
import { t } from '../app/localization.ts';

export interface PrefabSpec {
  name: string;
  icon: string;
  components: ComponentType[];
  overrides?: Record<string, unknown>;
}

export const PREFABS: PrefabSpec[] = [
  { name: '球体', icon: '●', components: ['mesh', 'material'], overrides: { mesh: { shape: 'sphere', radius: 0.8 }, material: { color: '#7aa2f7' } } },
  { name: '立方体', icon: '■', components: ['mesh', 'material'], overrides: { mesh: { shape: 'box' }, material: { color: '#f78c6c' } } },
  { name: '圆柱', icon: '▮', components: ['mesh', 'material'], overrides: { mesh: { shape: 'cylinder' } } },
  { name: '平面', icon: '▬', components: ['mesh', 'material'], overrides: { mesh: { shape: 'plane' }, material: { color: '#2a3448' } } },
  { name: '平行光', icon: '☀', components: ['light'] },
  { name: '点光源', icon: '✦', components: ['light'], overrides: { light: { type: 'point' } } },
  { name: '相机', icon: '◎', components: ['camera'] },
  { name: '刚体对象', icon: '⬡', components: ['mesh', 'material', 'rigidbody'] },
];

export interface AssetsPanelProps {
  scene: SceneDocument;
  onSpawn: (prefab: PrefabSpec) => void;
  onSelectBlueprint: (id: string) => void;
  onCreateBlueprint: () => void;
}

export function AssetsPanel({ scene, onSpawn, onSelectBlueprint, onCreateBlueprint }: AssetsPanelProps) {
  return (
    <section className="panel assets-panel">
      <div className="panel-heading"><span>{t('ui.assets')}</span></div>
      <div className="asset-group">
        <div className="asset-subtitle">预制体 Prefabs</div>
        <div className="asset-grid">
          {PREFABS.map((prefab) => (
            <button key={prefab.name} className="asset-tile" onClick={() => onSpawn(prefab)}>
              <span className="asset-icon">{prefab.icon}</span>
              <span>{prefab.name}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="asset-group">
        <div className="asset-subtitle">
          行为蓝图 Blueprints
          <button className="mini" onClick={onCreateBlueprint}>+</button>
        </div>
        {Object.entries(scene.blueprints).map(([id, graph]) => (
          <div key={id} className="asset-row" onClick={() => onSelectBlueprint(id)}>
            <span>⚙</span>
            <span>{graph.name || id}</span>
            <span className="asset-meta">{graph.nodes.length} 节点</span>
          </div>
        ))}
      </div>
      <div className="asset-group">
        <div className="asset-subtitle">数据表 Data Tables</div>
        {Object.entries(scene.dataTables).length === 0
          ? <div className="asset-empty">可在底部「数据表」导入电路结果</div>
          : Object.entries(scene.dataTables).map(([name, values]) => (
            <div key={name} className="asset-row"><span>▤</span><span>{name}</span><span className="asset-meta">{values.length}</span></div>
          ))}
      </div>
    </section>
  );
}
