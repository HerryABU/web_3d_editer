let counter = 0;

/** 生成页面 / 文本块 ID，前缀便于阅读，序号保证同一毫秒内也不重复。 */
export function nextId(prefix: string): string {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}`;
}
