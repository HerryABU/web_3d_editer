export function findCycle(ids: string[], adjacency: Map<string, string[]>): string[] {
  const state = new Map<string, number>(); // 0 unvisited, 1 visiting, 2 done
  const stack: string[] = [];
  const sorted = [...ids].sort();
  const dfs = (id: string): string[] | null => {
    state.set(id, 1);
    stack.push(id);
    for (const next of [...(adjacency.get(id) || [])].sort()) {
      if (state.get(next) === 1) {
        return [...stack.slice(stack.indexOf(next)), next];
      }
      if (!state.get(next)) {
        const found = dfs(next);
        if (found) return found;
      }
    }
    stack.pop();
    state.set(id, 2);
    return null;
  };
  for (const id of sorted) {
    if (!state.get(id)) {
      const found = dfs(id);
      if (found) return found;
    }
  }
  return [];
}
