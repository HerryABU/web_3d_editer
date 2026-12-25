import { useState } from 'react';
import type { DragEvent } from 'react';
import { computeReorderIndex, dropPositionFromPointer, type DropPosition } from './dnd.ts';

export interface ListDropHint {
  id: string;
  position: DropPosition;
}

/**
 * 通用列表拖拽排序 Hook（页面列表、文本块列表、大纲列表共用）：
 * 追踪被拖项与落点指示线，松手时把落点换算成 reorder 所需的最终下标。
 */
export function useListDrag(ids: string[], onReorder: (draggedId: string, toIndex: number) => void) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropHint, setDropHint] = useState<ListDropHint | null>(null);

  const endDrag = () => {
    setDraggingId(null);
    setDropHint(null);
  };

  const startDrag = (id: string) => (event: DragEvent<HTMLElement>) => {
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', id);
    }
    setDraggingId(id);
  };

  const dragOver = (id: string) => (event: DragEvent<HTMLElement>) => {
    if (!draggingId || draggingId === id) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    const position = dropPositionFromPointer(event.clientY, event.currentTarget.getBoundingClientRect());
    setDropHint((prev) => (prev && prev.id === id && prev.position === position ? prev : { id, position }));
  };

  const drop = (id: string) => (event: DragEvent<HTMLElement>) => {
    if (!draggingId) return;
    event.preventDefault();
    const position = dropHint && dropHint.id === id
      ? dropHint.position
      : dropPositionFromPointer(event.clientY, event.currentTarget.getBoundingClientRect());
    const dragged = draggingId;
    endDrag();
    if (dragged === id) return;
    const toIndex = computeReorderIndex(ids, dragged, id, position);
    if (toIndex !== null) onReorder(dragged, toIndex);
  };

  return {
    draggingId,
    dropHint,
    endDrag,
    startDrag,
    dragOver,
    drop,
    dropClassOf: (id: string): string => (dropHint && dropHint.id === id ? `drop-${dropHint.position}` : ''),
    draggableProps: (id: string) => ({
      draggable: true,
      onDragStart: startDrag(id),
      onDragEnd: endDrag,
      onDragOver: dragOver(id),
      onDrop: drop(id),
    }),
  };
}
