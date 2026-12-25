import { useState } from 'react';
import type { SceneDocument } from '@web3d/scene-model';
import { t } from '../app/localization.ts';

export interface HierarchyPanelProps {
  scene: SceneDocument;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onAdd: (name: string, parentId: string | null) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onToggleVisible: (id: string) => void;
  onReparent: (id: string, parentId: string | null) => void;
}

const icons: Record<string, string> = {
  mesh: '◈', light: '☀', camera: '◎', rigidbody: '⬡', behavior: '⚙',
};

export function HierarchyPanel(props: HierarchyPanelProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const { scene } = props;

  const toggleCollapse = (id: string) => {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id); else next.add(id);
    setCollapsed(next);
  };

  const renderNode = (id: string, depth: number) => {
    const entity = scene.entities[id];
    if (!entity) return null;
    const hasChildren = entity.children.length > 0;
    const componentTags = Object.keys(entity.components).filter((k) => k !== 'transform').slice(0, 3);
    return (
      <div key={id}>
        <div
          className={`hierarchy-row ${props.selectedId === id ? 'selected' : ''}`}
          style={{ paddingLeft: 8 + depth * 14 }}
          draggable
          onDragStart={(e) => e.dataTransfer.setData('application/x-web3d-entity', id)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const dragged = e.dataTransfer.getData('application/x-web3d-entity');
            if (dragged) props.onReparent(dragged, id);
          }}
          onClick={() => props.onSelect(id)}
        >
          <button className="tree-toggle" onClick={(e) => { e.stopPropagation(); if (hasChildren) toggleCollapse(id); }}>
            {hasChildren ? (collapsed.has(id) ? '▸' : '▾') : '·'}
          </button>
          <span className="entity-icon">{componentTags.map((k) => icons[k]).join('') || '○'}</span>
          {editingId === id ? (
            <input
              autoFocus
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={() => { props.onRename(id, draftName); setEditingId(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { props.onRename(id, draftName); setEditingId(null); } }}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <span className="entity-name" onDoubleClick={(e) => { e.stopPropagation(); setEditingId(id); setDraftName(entity.name); }}>{entity.name}</span>
          )}
          <button className="row-action" title="显示/隐藏" onClick={(e) => { e.stopPropagation(); props.onToggleVisible(id); }}>{entity.visible ? '◉' : '○'}</button>
          <button className="row-action" title="删除" onClick={(e) => { e.stopPropagation(); props.onDelete(id); }}>×</button>
        </div>
        {hasChildren && !collapsed.has(id) && entity.children.map((childId) => renderNode(childId, depth + 1))}
      </div>
    );
  };

  return (
    <section className="panel hierarchy-panel">
      <div className="panel-heading">
        <span>{t('ui.hierarchy')} ({Object.keys(scene.entities).length})</span>
        <button title="新建空对象" onClick={() => props.onAdd('新对象', null)}>+</button>
      </div>
      <div
        className="hierarchy-root-drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const dragged = e.dataTransfer.getData('application/x-web3d-entity');
          if (dragged) props.onReparent(dragged, null);
        }}
      >
        {scene.rootIds.map((id) => renderNode(id, 0))}
      </div>
    </section>
  );
}
