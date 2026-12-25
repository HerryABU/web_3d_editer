import { preprocessExpression } from '@web3d/codegen-core';
import type { CodegenContext } from '../../registry/types.ts';

export function requireTarget(ctx: CodegenContext): string {
  const target = ctx.inputs.target;
  if (!target) {
    throw new Error(`${ctx.node.type} (${ctx.node.id}) requires a connected target mesh`);
  }
  return target;
}

export function numericValue(
  ctx: CodegenContext,
  portId: string,
  configKey: string,
): string {
  const connected = ctx.inputs[portId];
  if (connected) return connected;
  const raw = ctx.config<string | number>(configKey);
  const js = typeof raw === 'number' ? String(raw) : preprocessExpression(String(raw)).js;
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(js)) {
    return ctx.constant(configKey, Number(js));
  }
  return js;
}

export function parsePoints(raw: string): number[][] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((p) => Array.isArray(p) && p.length === 3 && p.every((v) => typeof v === 'number'))) {
      return parsed;
    }
  } catch {
    // fall through to default
  }
  return [[0, 0, 0], [4, 0, 0], [4, 2, 0]];
}
