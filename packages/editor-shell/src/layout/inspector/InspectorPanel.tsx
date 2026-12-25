import { COMPONENT_CATALOG, defaultComponent, type ComponentType, type Entity, type SceneDocument, type TransformComponent } from '@web3d/scene-model';
import { t } from '../../app/localization.ts';
import { ComponentEditor } from './ComponentEditor.tsx';
import { TransformEditor } from './TransformEditor.tsx';

export interface InspectorPanelProps {
  scene: SceneDocument;
  entity: Entity | null;
  onChangeTransform: (transform: TransformComponent) => void;
  onChangeComponent: <K extends ComponentType>(type: K, value: ComponentMapValue) => void;
  onAddComponent: (type: ComponentType) => void;
  onRemoveComponent: (type: ComponentType) => void;
  onRename: (name: string) => void;
  onOpenBlueprint: (id: string) => void;
}

type ComponentMapValue = unknown;

export function InspectorPanel({
  scene, entity, onChangeTransform, onChangeComponent, onAddComponent, onRemoveComponent, onRename, onOpenBlueprint,
}: InspectorPanelProps) {
  if (!entity) {
    return <div className="inspector-empty">在场景层级或视口中选择一个对象以编辑其属性</div>;
  }
  const available = COMPONENT_CATALOG.filter((entry) => !entry.required && !entity.components[entry.type]);
  return (
    <div className="inspector-body">
      <div className="inspector-entity-header">
        <input value={entity.name} onChange={(e) => onRename(e.target.value)} />
        <span className="entity-id">{entity.id}</span>
      </div>
      <TransformEditor entity={entity} onChange={onChangeTransform} />
      {COMPONENT_CATALOG.filter((entry) => entry.type !== 'transform' && entity.components[entry.type]).map((entry) => (
        <div className="inspector-component" key={entry.type}>
          <ComponentEditor
            type={entry.type}
            value={entity.components[entry.type]!}
            scene={scene}
            onChange={(patch) => onChangeComponent(entry.type, { ...(entity.components[entry.type] || defaultComponent(entry.type)), ...patch })}
          />
          <div className="component-actions">
            {entry.type === 'behavior' && (entity.components.behavior?.blueprintId) && (
              <button className="mini" onClick={() => onOpenBlueprint(entity.components.behavior!.blueprintId)}>编辑蓝图</button>
            )}
            <button className="mini danger" onClick={() => onRemoveComponent(entry.type)}>移除</button>
          </div>
        </div>
      ))}
      <div className="inspector-section">
        <div className="inspector-section-title">组件</div>
        <div className="add-component-row">
          <select defaultValue="" onChange={(e) => { if (e.target.value) onAddComponent(e.target.value as ComponentType); e.target.value = ''; }}>
            <option value="">添加组件…</option>
            {available.map((entry) => <option key={entry.type} value={entry.type}>{t(entry.labelKey)}</option>)}
          </select>
        </div>
      </div>
    </div>
  );
}
