export function topologicalSort(
  ids: string[],
  adjacency: Map<string, string[]>,
  indegree: Map<string, number>,
): string[] {
  const copy = new Map(ids.map((id) => [id, indegree.get(id) || 0]));
  const ready = ids.filter((id) => (copy.get(id) || 0) === 0).sort();
  const order: string[] = [];
  while (ready.length > 0) {
    const id = ready.shift()!;
    order.push(id);
    for (const target of [...(adjacency.get(id) || [])].sort()) {
      const degree = (copy.get(target) || 0) - 1;
      copy.set(target, degree);
      if (degree === 0) {
        ready.push(target);
        ready.sort();
      }
    }
  }
  return order;
}
