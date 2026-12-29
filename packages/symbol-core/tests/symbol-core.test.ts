import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateExpression, expandExpr, exprToPolynomial,   FORMULA_CATEGORY_LABELS,
  polyDerivative, polyIntegrate, polynomialToExpr, serializeExpr, simplifyDerivative,
  solveEquation, SYMBOL_FORMULA_CATALOG, symbolicDerivative, validateFormulaBank,
  univariateCoefficients,
} from '../src/index.ts';
import { emitKernelBundle } from '../src/codegen/index.ts';
import { parseExpr } from '@web3d/geo3d';

test('精确多项式展开与化简合并同类项', () => {
  const expanded = expandExpr(parseExpr('(x + 1)^2 - (x^2 + 2*x)'));
  assert.equal(serializeExpr(expanded), '1');
  const coeffs = univariateCoefficients(exprToPolynomial(parseExpr('0.1*x^2 + 0.2*x + 0.3')), 'x');
  assert.deepEqual(coeffs, [
    { n: '3', d: '10' },
    { n: '1', d: '5' },
    { n: '1', d: '10' },
  ]);
  const simplified = simplifyDerivative(parseExpr('x^3 + 2*x + 1'), 'x');
  assert.equal(evaluateExpression(serializeExpr(simplified), { x: 2 }), 14);
  assert.equal(evaluateExpression(serializeExpr(simplified), { x: 0 }), 2);
});

test('多项式精确求导与积分互逆', () => {
  const poly = exprToPolynomial(parseExpr('(1/3)*x^3 - 2*x + 5'));
  const d = polyDerivative(poly, 'x');
  assert.deepEqual(
    [...polyIntegrate(d, 'x').entries()],
    [...exprToPolynomial(parseExpr('(1/3)*x^3 - 2*x')).entries()],
  );
  const trigDerivative = symbolicDerivative('sin(2*x) + x^2', 'x');
  assert.ok(Math.abs(evaluateExpression(trigDerivative, { x: 0.5 }) - (2 * Math.cos(1) + 1)) < 1e-9);
});

test('符号求解：一次、二次与恒等式', () => {
  const linear = solveEquation('F', 'm*a', 'm', { F: 12, a: 4 });
  assert.equal(linear.kind, 'exact');
  assert.deepEqual(linear.solutions, ['3']);

  const quadratic = solveEquation('x^2 - 5*x + 6', '0', 'x');
  assert.equal(quadratic.kind, 'exact');
  assert.deepEqual(quadratic.solutions, ['2', '3']);

  const noReal = solveEquation('x^2 + 1', '0', 'x');
  assert.equal(noReal.kind, 'none');

  const identity = solveEquation('2*x + 4', '2*(x + 2)', 'x');
  assert.equal(identity.kind, 'identity');

  const numeric = solveEquation('x^3 - 2*x - 5', '0', 'x');
  assert.equal(numeric.kind, 'numeric');
  assert.ok(Math.abs(evaluateExpression('x^3 - 2*x - 5', { x: Number(numeric.solutions[0]) })) < 1e-6);
});

test('C++ / Rust / NodeJS 内核由同一精确 AST 生成且指纹一致', () => {
  const source = 'm * v^2 / 2 + sin(t)';
  const bundle = emitKernelBundle(source, { functionName: 'energy' });
  assert.equal(bundle.cpp.fingerprint, bundle.rust.fingerprint);
  assert.equal(bundle.rust.fingerprint, bundle.node.fingerprint);
  assert.match(bundle.cpp.code, /double energy\(double m, double t, double v\)/);
  assert.match(bundle.cpp.code, /std::pow\(v, \(2\.0 \/ 1\.0\)\)/);
  assert.match(bundle.rust.code, /pub fn energy\(m: f64, t: f64, v: f64\) -> f64/);
  assert.match(bundle.rust.code, /f64::powf/);
  assert.match(bundle.node.code, /export function energy\(m, t, v\)/);
  assert.match(bundle.node.code, /Math\.sin\(t\)/);
  assert.doesNotThrow(() => new Function(bundle.node.code.replace('export function', 'function')));
  const js = new Function(`${bundle.node.code.replace('export function', 'function')}; return energy;`)();
  assert.ok(Math.abs(js(2, 0, 3) - 9) < 1e-9);
});

test('物理/化学/数学公式库全部通过精确 AST 校验并可求解', () => {
  assert.deepEqual(validateFormulaBank(), []);
  assert.ok(SYMBOL_FORMULA_CATALOG.length >= 30);
  assert.deepEqual(Object.keys(FORMULA_CATEGORY_LABELS), ['math', 'physics', 'chemistry']);
  const byId = (id: string) => SYMBOL_FORMULA_CATALOG.find((item) => item.id === id)!;
  assert.equal(evaluateExpression(byId('phys-kinetic-energy').expression, { m: 2, v: 3 }), 9);
  assert.equal(evaluateExpression(byId('chem-ph').expression, { c: 0.001 }), 3);
  const gas = solveEquation('p * V', 'n * R * T', 'V', { p: 1000, n: 2, R: 8.314, T: 300 });
  assert.equal(gas.kind, 'exact');
  assert.ok(Math.abs(Number(gas.solutions[0]) - 4.9884) < 0.001);
});
