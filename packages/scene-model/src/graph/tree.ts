import type { ComponentMap, ComponentType, Entity, SceneDocument } from '../types/index.ts';
import { defaultComponent } from './defaults.ts';

export function entityOrder(scene: SceneDocument): string[] {
  const result: string[] = [];
  const visit = (ids: string[]) => {
    for (const id of ids) {
      const entity = scene.entities[id];
      if (!entity || result.includes(id)) continue;
      result.push(id);
      visit(entity.children);
    }
  };
  visit(scene.rootIds);
  for (const id of Object.keys(scene.entities).sort()) {
    if (!result.includes(id)) result.push(id);
  }
  return result;
}

export function addEntity(
  scene: SceneDocument,
  options: { id?: string; name: string; parentId?: string | null; components?: ComponentType[] },
): { scene: SceneDocument; id: string } {
  const id = options.id || `e_${options.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString(36).slice(-4)}`;
  const parentId = options.parentId || null;
  const entity: Entity = {
    id,
    name: options.name,
    parentId,
    children: [],
    visible: true,
    components: { transform: defaultComponent('transform') },
  };
  for (const type of options.components || []) {
    entity.components[type] = defaultComponent(type) as never;
  }
  const entities = { ...scene.entities, [id]: entity };
  if (parentId && entities[parentId]) {
    entities[parentId] = { ...entities[parentId], children: [...entities[parentId].children, id] };
  }
  const rootIds = parentId ? scene.rootIds : [...scene.rootIds, id];
  return { scene: { ...scene, entities, rootIds }, id };
}

export function removeEntity(scene: SceneDocument, id: string): SceneDocument {
  const target = scene.entities[id];
  if (!target) return scene;
  const entities = { ...scene.entities };
  const collect = (current: string, acc: string[] = []): string[] => {
    acc.push(current);
    for (const child of entities[current]?.children || []) collect(child, acc);
    return acc;
  };
  for (const removed of collect(id)) delete entities[removed];
  if (target.parentId && entities[target.parentId]) {
    entities[target.parentId] = {
      ...entities[target.parentId],
      children: entities[target.parentId].children.filter((c) => c !== id),
    };
  }
  return {
    ...scene,
    entities,
    rootIds: scene.rootIds.filter((r) => r !== id),
  };
}

export function reparentEntity(scene: SceneDocument, id: string, newParentId: string | null): SceneDocument {
  const entity = scene.entities[id];
  if (!entity || id === newParentId) return scene;
  // prevent cycles: newParent must not be a descendant of id
  const isDescendant = (candidate: string): boolean => {
    let cur: string | null = candidate;
    while (cur) {
      if (cur === id) return true;
      cur = scene.entities[cur]?.parentId || null;
    }
    return false;
  };
  if (newParentId && !scene.entities[newParentId]) return scene;
  if (newParentId && isDescendant(newParentId)) return scene;
  const entities = { ...scene.entities };
  if (entity.parentId && entities[entity.parentId]) {
    entities[entity.parentId] = { ...entities[entity.parentId], children: entities[entity.parentId].children.filter((c) => c !== id) };
  }
  if (newParentId) {
    entities[newParentId] = { ...entities[newParentId], children: [...entities[newParentId].children, id] };
  }
  entities[id] = { ...entities[id], parentId: newParentId };
  const rootIds = newParentId ? scene.rootIds.filter((r) => r !== id) : [...scene.rootIds.filter((r) => r !== id), id];
  return { ...scene, entities, rootIds };
}

export function setComponent<K extends ComponentType>(
  scene: SceneDocument,
  id: string,
  type: K,
  value: ComponentMap[K] | null,
): SceneDocument {
  const entity = scene.entities[id];
  if (!entity) return scene;
  const components = { ...entity.components };
  if (value === null) {
    if (type === 'transform') return scene;
    delete components[type];
  } else {
    components[type] = value;
  }
  return { ...scene, entities: { ...scene.entities, [id]: { ...entity, components } } };
}

export function updateComponentField<K extends ComponentType>(
  scene: SceneDocument,
  id: string,
  type: K,
  field: keyof ComponentMap[K],
  value: unknown,
): SceneDocument {
  const entity = scene.entities[id];
  const current = entity?.components[type] || defaultComponent(type);
  return setComponent(scene, id, type, { ...current, [field]: value } as ComponentMap[K]);
}

export function renameEntity(scene: SceneDocument, id: string, name: string): SceneDocument {
  const entity = scene.entities[id];
  if (!entity) return scene;
  return { ...scene, entities: { ...scene.entities, [id]: { ...entity, name } } };
}

export function toggleVisibility(scene: SceneDocument, id: string): SceneDocument {
  const entity = scene.entities[id];
  if (!entity) return scene;
  return { ...scene, entities: { ...scene.entities, [id]: { ...entity, visible: !entity.visible } } };
}
