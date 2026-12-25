import { simulate } from '@spice-ts/core';
import { validateNetlist } from '../netlist/validate.ts';
import type { CircuitResult } from './types.ts';

export async function solveNetlist(netlist: string): Promise<CircuitResult> {
  const validation = validateNetlist(netlist);
  if (!validation.ok) throw new Error(`Invalid netlist: ${validation.errors.join('; ')}`);
  const raw = await simulate(netlist);

  const dcVoltages: Record<string, number> = {};
  if (raw.dc) {
    for (const [node, value] of raw.dc.voltages) {
      dcVoltages[node] = value;
    }
  }

  const series = raw.transient ? {
    time: [...raw.transient.time],
    voltages: Object.fromEntries([...raw.transient.voltages.entries()]),
    currents: Object.fromEntries([...raw.transient.currents.entries()]),
  } : null;

  const ac = raw.ac ? {
    frequencies: [...raw.ac.frequencies],
    magnitudes: Object.fromEntries(
      [...raw.ac.voltages.entries()].map(([node, values]) => [node, values.map((v) => Math.abs(v.re + v.im))]),
    ),
  } : null;

  const analysis = raw.transient ? 'tran' : raw.ac ? 'ac' : raw.dcSweep ? 'dc' : 'op';
  return { analysis, dcVoltages, series, frequencies: ac?.frequencies || null, magnitudes: ac?.magnitudes || null };
}
