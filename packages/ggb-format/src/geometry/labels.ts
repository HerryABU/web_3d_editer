/** GeoGebra 标签分配器：保证命令输入 / 输出引用的名字唯一且在文件内合法。 */
export interface LabelAllocator {
  has(label: string): boolean;
  claim(label: string): string;
  next(prefix: string): string;
}

const VALID_LABEL = /^[\p{L}_][\p{L}\p{N}_']*$/u;

export function isValidGgbLabel(label: string): boolean {
  return VALID_LABEL.test(label);
}

export function createLabelAllocator(initial: Iterable<string> = [], reserved: Iterable<string> = []): LabelAllocator {
  const used = new Set<string>(reserved);
  for (const label of initial) used.add(label);
  const counters = new Map<string, number>();
  return {
    has: (label) => used.has(label),
    claim(label) {
      if (!used.has(label)) {
        used.add(label);
        return label;
      }
      let index = 2;
      while (used.has(`${label}_${index}`)) index += 1;
      const next = `${label}_${index}`;
      used.add(next);
      return next;
    },
    next(prefix) {
      let index = counters.get(prefix) ?? 1;
      while (used.has(`${prefix}${index}`)) index += 1;
      const label = `${prefix}${index}`;
      used.add(label);
      counters.set(prefix, index + 1);
      return label;
    },
  };
}
