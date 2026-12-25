import test from 'node:test';
import assert from 'node:assert/strict';
import { rcStepNetlist, solveNetlist, voltageDividerNetlist } from '../../src/index.ts';

test('DC operating point solves voltage divider', async () => {
  const result = await solveNetlist(voltageDividerNetlist);
  assert.equal(result.analysis, 'op');
  assert.ok(Math.abs(result.dcVoltages.out - 2.5) < 1e-6);
});

test('transient analysis returns time and voltage series', async () => {
  const result = await solveNetlist(rcStepNetlist);
  assert.equal(result.analysis, 'tran');
  assert.ok(result.series);
  assert.ok(result.series!.time.length > 10);
  assert.ok(result.series!.voltages.out.length === result.series!.time.length);
});

test('rejects netlist without analysis or source', async () => {
  await assert.rejects(() => solveNetlist('R1 1 0 1k\n.end\n'), /Invalid netlist/);
});
