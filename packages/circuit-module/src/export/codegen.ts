export interface CircuitExportOptions {
  name: string;
  netlist: string;
}

export function generateCircuitSource(options: CircuitExportOptions): string {
  const netlistLiteral = JSON.stringify(options.netlist.trim() + '\n');
  return `import { simulate } from '@spice-ts/core';

export const NETLIST = ${netlistLiteral};

export async function runCircuit() {
  const result = await simulate(NETLIST);
  return {
    dcVoltages: result.dc ? Object.fromEntries(result.dc.voltages) : {},
    transient: result.transient
      ? {
          time: [...result.transient.time],
          voltages: Object.fromEntries(result.transient.voltages),
          currents: Object.fromEntries(result.transient.currents),
        }
      : null,
  };
}
`;
}

export function generateCircuitPackageJson(): string {
  return JSON.stringify({
    name: 'circuit-export',
    version: '1.0.0',
    private: true,
    type: 'module',
    dependencies: { '@spice-ts/core': '0.3.0' },
  }, null, 2) + '\n';
}
