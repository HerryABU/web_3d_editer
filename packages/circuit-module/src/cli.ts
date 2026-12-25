import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rcStepNetlist, voltageDividerNetlist } from './netlist/demo.ts';
import { solveNetlist } from './solver/simulate.ts';
import { extractDataTable } from './export/data-table.ts';
import { generateCircuitPackageJson, generateCircuitSource } from './export/codegen.ts';

export async function runCli(args: string[]): Promise<void> {
  const demoMode = args.includes('--demo');
  const netlistIndex = args.indexOf('--netlist');
  const outIndex = args.indexOf('--out');
  const outDir = outIndex >= 0 ? args[outIndex + 1] : 'dist/circuit';
  const netlist = demoMode ? rcStepNetlist : netlistIndex >= 0 ? readFileSync(args[netlistIndex + 1], 'utf8') : voltageDividerNetlist;

  const result = await solveNetlist(netlist);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'netlist.cir'), netlist, 'utf8');
  writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
  writeFileSync(join(outDir, 'circuit.ts'), generateCircuitSource({ name: 'circuit-export', netlist }), 'utf8');
  writeFileSync(join(outDir, 'package.json'), generateCircuitPackageJson(), 'utf8');
  const firstNode = result.series ? Object.keys(result.series.voltages)[0] : Object.keys(result.dcVoltages)[0];
  const table = firstNode ? extractDataTable(result, firstNode) : null;
  if (table) writeFileSync(join(outDir, 'data-table.json'), JSON.stringify(table, null, 2) + '\n', 'utf8');
  console.log(`circuit export written to ${outDir} (analysis: ${result.analysis})`);
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}`) {
  runCli(process.argv.slice(2)).catch((err) => { console.error(err); process.exit(1); });
}
