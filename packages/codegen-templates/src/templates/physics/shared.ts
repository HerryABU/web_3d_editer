import { preprocessExpression } from '@web3d/codegen-core';
import type { CodegenContext } from '../../registry/types.ts';

export function fixedDtConstant(ctx: CodegenContext): string {
  const steps = Number(ctx.config('fixedDtSteps'));
  return ctx.builder.defineConstant('FIXED_DT', `1 / ${Number.isFinite(steps) && steps > 0 ? steps : 240}`);
}

export function numericPortOrConfig(ctx: CodegenContext, portId: string, configKey: string): string {
  const connected = ctx.inputs[portId];
  if (connected) return connected;
  const raw = ctx.config<string | number>(configKey);
  const js = typeof raw === 'number' ? String(raw) : preprocessExpression(String(raw)).js;
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(js)) return ctx.constant(configKey, Number(js));
  return js;
}

export function shapeTypeOf(ctx: CodegenContext): 'sphere' | 'box' | 'cylinder' | 'plane' {
  const shape = String(ctx.config('shape') || 'auto');
  if (['sphere', 'box', 'cylinder', 'plane'].includes(shape)) return shape as 'sphere' | 'box' | 'cylinder' | 'plane';
  const meshType = ctx.inputs.mesh || '';
  if (meshType.includes('sphere')) return 'sphere';
  if (meshType.includes('cylinder')) return 'cylinder';
  if (meshType.includes('plane')) return 'plane';
  return 'box';
}

export function axisVector(axis: string, value: string): string {
  if (axis === 'x') return `new BABYLON.Vector3(${value}, 0, 0)`;
  if (axis === 'z') return `new BABYLON.Vector3(0, 0, ${value})`;
  return `new BABYLON.Vector3(0, ${value}, 0)`;
}
