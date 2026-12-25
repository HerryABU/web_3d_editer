import type { CircuitResult } from '../solver/types.ts';

/**
 * Data interface to 3D scenes: numeric series transferred via JSON file,
 * never through editor node edges or shared imports.
 */
export function extractDataTable(result: CircuitResult, node: string): { name: string; values: number[] } | null {
  const values = result.series?.voltages[node] || result.magnitudes?.[node];
  if (!values) return null;
  return { name: `circuit-voltage-${node}`, values: [...values] };
}
