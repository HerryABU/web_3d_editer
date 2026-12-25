export function safeIdentifier(input: string): string {
  const cleaned = input.replace(/[^A-Za-z0-9_]/g, '_').replace(/^_+/g, '');
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : 'n_' + cleaned;
}

export function literalOf(value: string | number | boolean): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (Number.isFinite(value)) return String(value);
  return '0';
}

export class ConstantRegistry {
  private entries = new Map<string, string>();

  define(name: string, value: string): string {
    const identifier = safeIdentifier(name).toUpperCase();
    if (!this.entries.has(identifier)) this.entries.set(identifier, value);
    return identifier;
  }

  fromConfig(nodeId: string, key: string, value: string | number | boolean): string {
    return this.define(`${safeIdentifier(nodeId)}_${safeIdentifier(key)}`, literalOf(value));
  }

  entriesSorted(): Record<string, string> {
    return Object.fromEntries([...this.entries.entries()].sort((a, b) => a[0].localeCompare(b[0])));
  }
}
