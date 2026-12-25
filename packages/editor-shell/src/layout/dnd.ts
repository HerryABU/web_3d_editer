/** 拖拽排序的纯计算：页面列表与文本块列表共用。 */

export type DropPosition = 'before' | 'after';

/** 根据指针在目标元素中的纵向位置决定落在其上方还是下方。 */
export function dropPositionFromPointer(pointerY: number, rect: { top: number; height: number }): DropPosition {
  return pointerY < rect.top + rect.height / 2 ? 'before' : 'after';
}

/**
 * 根据落点换算 reorderPage / reorderBlock 的目标下标（语义：先移除源项，再插入到 toIndex）。
 * 源项与目标相同、id 不存在或落点等于原位时返回 null（无需提交历史）。
 */
export function computeReorderIndex(
  ids: string[],
  draggedId: string,
  targetId: string,
  position: DropPosition,
): number | null {
  const from = ids.indexOf(draggedId);
  const target = ids.indexOf(targetId);
  if (from < 0 || target < 0 || from === target) return null;
  let insertAt = position === 'before' ? target : target + 1;
  if (from < insertAt) insertAt -= 1;
  return insertAt === from ? null : insertAt;
}
