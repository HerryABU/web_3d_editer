import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FORMULA_PRESETS, SYMBOL_FORMULA_PRESETS } from '../../src/app/formula-presets.ts';
import { runSymbolicCommand } from '../../src/app/symbolic-solver.ts';

test('公式模板内置数学/物理/化学精确符号公式', () => {
  assert.equal(FORMULA_PRESETS.length, 7);
  assert.ok(SYMBOL_FORMULA_PRESETS.length >= 30);
  const ids = new Set(SYMBOL_FORMULA_PRESETS.map((item) => item.id));
  assert.ok(ids.has('phys-newton-second'));
  assert.ok(ids.has('chem-nernst'));
  assert.ok(ids.has('math-quadratic-root'));
  assert.ok(SYMBOL_FORMULA_PRESETS.every((item) => typeof item.source === 'string' && Boolean(item.symbolic)));

  // 精确符号公式库必须挂在当前 Office Ribbon 的「公式」选项卡上，而非仅存在于旧组件
  const tabSource = readFileSync(resolve(import.meta.dirname, '../../src/layout/ribbon/tabs/FormulaTab.tsx'), 'utf8');
  assert.ok(tabSource.includes('SYMBOL_FORMULA_PRESETS'));
  assert.ok(tabSource.includes('data-symbol-formula'));
});

test('控制台 /solve 支持公式库 ID 与任意等式精确求解', () => {
  const byId = runSymbolicCommand('/solve phys-newton-second F=12 a=4 for m');
  assert.equal(byId?.ok, true);
  assert.match(byId!.message, /m ∈ \{3\}/);

  const quadratic = runSymbolicCommand('/solve x^2 - 5*x + 6 = 0');
  assert.equal(quadratic?.ok, true);
  assert.match(quadratic!.message, /\{2, 3\}/);

  assert.equal(runSymbolicCommand('让球体做圆周运动'), null, '非符号命令交由运动命令处理');
});

test('控制台 /kernel 输出三端内核指纹，/formulas 列出公式库', () => {
  const kernel = runSymbolicCommand('/kernel m*v^2/2');
  assert.equal(kernel?.ok, true);
  assert.match(kernel!.message, /精确 AST/);
  assert.match(kernel!.message, /\[C\+\+17\]/);
  assert.match(kernel!.message, /\[Rust\]/);
  assert.match(kernel!.message, /\[Node\]/);

  const bank = runSymbolicCommand('/formulas chemistry');
  assert.equal(bank?.ok, true);
  assert.match(bank!.message, /chem-ph/);
});
