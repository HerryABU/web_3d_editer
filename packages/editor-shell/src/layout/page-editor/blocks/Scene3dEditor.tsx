import { useMemo } from 'react';
import type { Scene3dBlock } from '@web3d/project-model';
import type { SceneDocument } from '@web3d/scene-model';
import { Scene3dViewport } from './Scene3dViewport.tsx';

export interface Scene3dEditorProps {
  block: Scene3dBlock;
  scene: SceneDocument;
  onChange: (patch: Partial<Scene3dBlock>) => void;
}

/** 3D 演示块编辑器：内嵌实时 3D 舞台，可设置标题、说明、高度与聚焦对象。 */
export function Scene3dEditor(props: Scene3dEditorProps) {
  const { block, scene } = props;
  const meshes = useMemo(() => Object.values(scene.entities).filter((entity) => Boolean(entity.components.mesh)), [scene]);
  const height = Math.max(160, Math.min(560, Number.isFinite(block.height) ? block.height : 280));

  return (
    <div className="pe-scene-editor">
      <div className="pe-scene-toolbar">
        <input
          className="pe-scene-title"
          value={block.title}
          placeholder="3D 演示标题"
          aria-label="3D 演示标题"
          onChange={(event) => props.onChange({ title: event.target.value })}
        />
        <input
          className="pe-scene-caption"
          value={block.caption}
          placeholder="说明文字，例如：拖拽旋转 · 滚轮缩放"
          aria-label="3D 演示说明"
          onChange={(event) => props.onChange({ caption: event.target.value })}
        />
        <label className="pe-inline-number" title="3D 舞台高度（像素）">
          高度
          <input
            type="number"
            min={160}
            max={560}
            step={20}
            value={height}
            onChange={(event) => props.onChange({ height: Math.max(160, Math.min(560, Number(event.target.value) || 280)) })}
          />
        </label>
        <select
          aria-label="3D 演示聚焦对象"
          value={block.focusEntityId || ''}
          onChange={(event) => props.onChange({ focusEntityId: event.target.value || undefined })}
        >
          <option value="">全景视角</option>
          {meshes.map((mesh) => (
            <option key={mesh.id} value={mesh.id}>{mesh.name}</option>
          ))}
        </select>
      </div>
      <Scene3dViewport
        engine={scene.engine}
        scene={scene}
        height={height}
        focusEntityId={block.focusEntityId || undefined}
        ariaLabel={`3D 演示：${block.title || '场景'}`}
      />
      <div className="pe-scene-hint">
        页面中的 3D 内容就是这一块舞台：左键拖拽旋转视角、滚轮缩放；需要调整物体或动作命令时切到「3D 视口」，点 ▶ Play 可整页运行。
      </div>
    </div>
  );
}
