import type { ProjectDocument, Scene3dBlock } from '@web3d/project-model';
import type { RibbonAddBlock } from './types.ts';

export interface SceneRibbonProps {
  project: ProjectDocument;
  selectedBlock: Scene3dBlock | null;
  onAddBlock: RibbonAddBlock;
  onOpenViewport: () => void;
  onFocusSelectedEntity: (block: Scene3dBlock) => void;
  selectedEntityId: string | null;
}

/** 「3D 演示」选项卡：插入 3D 演示块并切到 3D 视口调整场景。 */
export function SceneRibbon(props: SceneRibbonProps) {
  const { project } = props;
  const entityCount = Object.keys(project.scene.entities).length;
  const selectedEntity = props.selectedEntityId ? project.scene.entities[props.selectedEntityId] : null;
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group">
        <span className="ribbon-group-title">3D 演示块</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command accent big" data-insert-3d onClick={() => props.onAddBlock('scene3d')}>
            <span className="ribbon-command-icon">3D</span>
            <span>插入 3D 演示</span>
          </button>
        </div>
      </div>
      <div className="ribbon-group ribbon-tip-group">
        <span className="ribbon-group-title">当前场景</span>
        <p className="ribbon-tip">
          {project.scene.engine === 'threejs' ? 'Three.js' : 'Babylon.js'} · {entityCount} 个对象 · 嵌入式舞台可旋转 / 缩放。
          页面中只需要插入几个块，3D 内容就通过「3D 演示」块出现。
        </p>
        <div className="ribbon-group-row">
          <button className="ribbon-text-button" onClick={props.onOpenViewport}>切到 3D 视口编辑 →</button>
          {props.selectedBlock && (
            <button
              className="ribbon-text-button"
              data-focus-entity
              disabled={!props.selectedEntityId}
              title={selectedEntity ? `让该 3D 演示聚焦到「${selectedEntity.name}」` : '先在 3D 视口选中一个对象'}
              onClick={() => props.onFocusSelectedEntity(props.selectedBlock!)}
            >
              聚焦到「{selectedEntity ? selectedEntity.name : '未选中对象'}」
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
