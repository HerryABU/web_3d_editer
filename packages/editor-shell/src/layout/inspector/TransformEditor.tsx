import type { Entity, TransformComponent, Vec3 } from '@web3d/scene-model';

const axes = ['X', 'Y', 'Z'] as const;

export interface TransformEditorProps {
  entity: Entity;
  onChange: (transform: TransformComponent) => void;
}

export function TransformEditor({ entity, onChange }: TransformEditorProps) {
  const transform = entity.components.transform as TransformComponent;
  const update = (field: 'position' | 'rotation' | 'scale', index: number, value: number) => {
    const next: Vec3 = [...transform[field]] as Vec3;
    next[index] = value;
    onChange({ ...transform, [field]: next });
  };
  return (
    <div className="inspector-section">
      <div className="inspector-section-title">变换 Transform</div>
      {(['position', 'rotation', 'scale'] as const).map((field) => (
        <div className="vec3-row" key={field}>
          <span className="vec3-label">{field === 'position' ? '位置' : field === 'rotation' ? '旋转°' : '缩放'}</span>
          {axes.map((axis, index) => (
            <label key={axis} className="vec3-field">
              <span className={`axis-${axis.toLowerCase()}`}>{axis}</span>
              <input
                type="number"
                step="0.1"
                value={transform[field][index]}
                onChange={(e) => update(field, index, Number(e.target.value))}
              />
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}
