import type {
  BehaviorComponent, CameraComponent, ComponentMap, ComponentType, Geo3dComponent, LightComponent,
  MaterialComponent, MeshComponent, RigidBodyComponent, SceneDocument,
} from '@web3d/scene-model';
import { t } from '../../app/localization.ts';
import { FieldRow } from './FieldRow.tsx';

export interface ComponentEditorProps {
  type: ComponentType;
  value: ComponentMap[ComponentType];
  scene: SceneDocument;
  onChange: (patch: Record<string, unknown>) => void;
}

export function ComponentEditor({ type, value, scene, onChange }: ComponentEditorProps) {
  const title = (
    <div className="inspector-section-title">
      <span>{t(`component.${type}`)}</span>
      {type !== 'transform' && <span className="component-badge">组件</span>}
    </div>
  );
  return (
    <div className="inspector-section">
      {title}
      {type === 'mesh' && <MeshFields value={value as MeshComponent} onChange={onChange} />}
      {type === 'material' && <MaterialFields value={value as MaterialComponent} onChange={onChange} />}
      {type === 'light' && <LightFields value={value as LightComponent} onChange={onChange} />}
      {type === 'camera' && <CameraFields value={value as CameraComponent} onChange={onChange} />}
      {type === 'rigidbody' && <RigidBodyFields value={value as RigidBodyComponent} onChange={onChange} />}
      {type === 'behavior' && <BehaviorFields value={value as BehaviorComponent} scene={scene} onChange={onChange} />}
      {type === 'geo3d' && <Geo3dFields value={value as Geo3dComponent} onChange={onChange} />}
    </div>
  );
}

function MeshFields({ value, onChange }: { value: MeshComponent; onChange: (p: Record<string, unknown>) => void }) {
  return (
    <>
      <FieldRow label="形状" type="select" value={value.shape} options={['sphere', 'box', 'cylinder', 'plane', 'custom']} onChange={(v) => onChange({ shape: v })} />
      <FieldRow label="半径" type="number" value={value.radius} onChange={(v) => onChange({ radius: v })} />
      <FieldRow label="宽度" type="number" value={value.width} onChange={(v) => onChange({ width: v })} />
      <FieldRow label="高度" type="number" value={value.height} onChange={(v) => onChange({ height: v })} />
      <FieldRow label="深度" type="number" value={value.depth} onChange={(v) => onChange({ depth: v })} />
      <FieldRow label="分段" type="number" value={value.segments} onChange={(v) => onChange({ segments: v })} />
      {value.shape === 'custom' && <FieldRow label="顶点数组" value={value.vertices} onChange={(v) => onChange({ vertices: v })} />}
    </>
  );
}

function MaterialFields({ value, onChange }: { value: MaterialComponent; onChange: (p: Record<string, unknown>) => void }) {
  return (
    <>
      <FieldRow label="颜色" type="color" value={value.color} onChange={(v) => onChange({ color: v })} />
      <FieldRow label="粗糙度" type="number" value={value.roughness} onChange={(v) => onChange({ roughness: v })} />
      <FieldRow label="金属度" type="number" value={value.metalness} onChange={(v) => onChange({ metalness: v })} />
      <FieldRow label="线框" type="boolean" value={value.wireframe} onChange={(v) => onChange({ wireframe: v })} />
    </>
  );
}

function LightFields({ value, onChange }: { value: LightComponent; onChange: (p: Record<string, unknown>) => void }) {
  return (
    <>
      <FieldRow label="类型" type="select" value={value.type} options={['directional', 'point']} onChange={(v) => onChange({ type: v })} />
      <FieldRow label="颜色" type="color" value={value.color} onChange={(v) => onChange({ color: v })} />
      <FieldRow label="强度" type="number" value={value.intensity} onChange={(v) => onChange({ intensity: v })} />
    </>
  );
}

function CameraFields({ value, onChange }: { value: CameraComponent; onChange: (p: Record<string, unknown>) => void }) {
  return (
    <>
      <FieldRow label="FOV" type="number" value={value.fov} onChange={(v) => onChange({ fov: v })} />
      <FieldRow label="轨道半径" type="number" value={value.orbitRadius} onChange={(v) => onChange({ orbitRadius: v })} />
      <FieldRow label="自动环绕" type="boolean" value={value.autoRotate} onChange={(v) => onChange({ autoRotate: v })} />
      <FieldRow label="环绕速度" type="number" value={value.autoRotateSpeed} onChange={(v) => onChange({ autoRotateSpeed: v })} />
      <FieldRow label="主相机" type="boolean" value={value.active} onChange={(v) => onChange({ active: v })} />
    </>
  );
}

function RigidBodyFields({ value, onChange }: { value: RigidBodyComponent; onChange: (p: Record<string, unknown>) => void }) {
  return (
    <>
      <FieldRow label="类型" type="select" value={value.type} options={['dynamic', 'static', 'kinematic']} onChange={(v) => onChange({ type: v })} />
      <FieldRow label="碰撞形状" type="select" value={value.shape} options={['auto', 'sphere', 'box', 'cylinder']} onChange={(v) => onChange({ shape: v })} />
      <FieldRow label="质量" type="number" value={value.mass} onChange={(v) => onChange({ mass: v })} />
      <FieldRow label="摩擦" type="number" value={value.friction} onChange={(v) => onChange({ friction: v })} />
      <FieldRow label="弹性" type="number" value={value.restitution} onChange={(v) => onChange({ restitution: v })} />
      <FieldRow label="力表达式" value={value.forceExpression} onChange={(v) => onChange({ forceExpression: v })} />
      <FieldRow label="力轴向" type="select" value={value.forceAxis} options={['x', 'y', 'z']} onChange={(v) => onChange({ forceAxis: v })} />
    </>
  );
}

function BehaviorFields({ value, scene, onChange }: { value: BehaviorComponent; scene: SceneDocument; onChange: (p: Record<string, unknown>) => void }) {
  return (
    <FieldRow
      label="蓝图"
      type="select"
      value={value.blueprintId}
      options={Object.keys(scene.blueprints)}
      onChange={(v) => onChange({ blueprintId: v })}
    />
  );
}

function Geo3dFields({ value, onChange }: { value: Geo3dComponent; onChange: (p: Record<string, unknown>) => void }) {
  return (
    <>
      <FieldRow label="图形预设" value={value.presetId} onChange={(v) => onChange({ presetId: v })} />
      <FieldRow label="x(t/u,v)" value={value.expressions.x} onChange={(v) => onChange({ expressions: { ...value.expressions, x: v } })} />
      <FieldRow label="y(t/u,v)" value={value.expressions.y} onChange={(v) => onChange({ expressions: { ...value.expressions, y: v } })} />
      <FieldRow label="z(t/u,v)" value={value.expressions.z} onChange={(v) => onChange({ expressions: { ...value.expressions, z: v } })} />
      <FieldRow label="动画速度" type="number" value={value.animation.speed} onChange={(v) => onChange({ animation: { ...value.animation, speed: v } })} />
      <FieldRow label="循环" type="boolean" value={value.animation.loop} onChange={(v) => onChange({ animation: { ...value.animation, loop: v } })} />
      <FieldRow label="动画模式" type="select" value={value.animation.mode} options={['move', 'trace']} onChange={(v) => onChange({ animation: { ...value.animation, mode: v } })} />
    </>
  );
}
